import type { FastifyPluginAsync } from "fastify";

import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
  CreateSubmittalSchema,
  UpdateSubmittalSchema,
  ActionApprovalStepSchema,
  CreateRevisionSchema,
  AddDistributionSchema,
  SubmittalQuerySchema,
  SubmittalStepActionParamsSchema,
  SubmittalDistParamsSchema,
  CreateSubmittalAttachmentSchema,
  SubmittalAttachmentParamSchema,
} from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import * as SubmittalService from "@/modules/submittals/services/submittal.service.js";
import * as SubmittalWorkflowService from "@/modules/submittals/services/submittal-workflow.service.js";
import {
  UploadSecurityError,
  sendUploadSecurityError,
} from "@/common/utils/upload-security.util.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
  sendBadRequest,
} from "@/common/utils/response.util.js";

const submittalTags = ["Submittals"];

export const submittalRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // List submittals for a project with filters & pagination
  fastify.get(
    "/projects/:projectId",
    {
      schema: {
        tags: submittalTags,
        summary: "List Project Submittals",
        description:
          "Retrieve submittals for a specific project with optional filtering by status, type, priority, ballInCourt, assignedToId, search term, and pagination.",
        params: projectIdParamSchema,
        querystring: SubmittalQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = SubmittalQuerySchema.parse(request.query || {});

      const result = await SubmittalService.getSubmittals(
        projectId,
        tenantId,
        query,
      );

      reply
        .header("x-total-count", String(result.pagination.total))
        .header("x-page", String(result.pagination.page))
        .header("x-limit", String(result.pagination.limit))
        .header("x-total-pages", String(result.pagination.totalPages));

      return sendSuccess(reply, result.data);
    },
  );

  // Project submittal analytics and status statistics
  fastify.get(
    "/projects/:projectId/stats",
    {
      schema: {
        tags: submittalTags,
        summary: "Get Submittal Statistics",
        description:
          "Retrieve aggregate counts, approval metrics, average turnaround days, and status breakdowns for project submittals.",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.getSubmittalStats(
        projectId,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Get single submittal details
  fastify.get(
    "/:id",
    {
      schema: {
        tags: submittalTags,
        summary: "Get Submittal by ID",
        description:
          "Retrieve detailed information for a single submittal including attachments, approval chain steps, revisions, and distribution entries.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.getSubmittalById(id, tenantId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Create new submittal
  fastify.post(
    "/",
    {
      schema: {
        tags: submittalTags,
        summary: "Create Submittal",
        description:
          "Create a new submittal under a project with automated sequence numbering (e.g., SUB-001).",
        body: CreateSubmittalSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateSubmittalSchema.parse(request.body);

      const result = await SubmittalService.createSubmittal({
        ...body,
        tenantId,
        userId,
      });

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  // Update submittal details
  fastify.patch(
    "/:id",
    {
      schema: {
        tags: submittalTags,
        summary: "Update Submittal",
        description:
          "Update submittal fields, assignee, dates, spec section, or review response.",
        params: idParamSchema,
        body: UpdateSubmittalSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = UpdateSubmittalSchema.parse(request.body);

      const result = await SubmittalService.updateSubmittal(
        id,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Delete submittal (soft delete)
  fastify.delete(
    "/:id",
    {
      schema: {
        tags: submittalTags,
        summary: "Delete Submittal",
        description: "Soft delete a submittal by ID.",
        params: idParamSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.deleteSubmittal(id, tenantId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendNoContent(reply);
    },
  );

  // ── Submittal Workflow Routes ─────────────────────────────────────────────

  // Submit draft submittal into review workflow
  fastify.post(
    "/:id/submit",
    {
      schema: {
        tags: submittalTags,
        summary: "Submit Submittal for Review",
        description:
          "Transition a draft submittal to submitted status and initialize the approval workflow chain.",
        params: idParamSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await SubmittalWorkflowService.submitSubmittal(
        id,
        tenantId,
        userId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      if ("error" in result && result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          result.message || "Invalid state",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Take approval action on a step
  fastify.post(
    "/:id/approval-steps/:stepId/action",
    {
      schema: {
        tags: submittalTags,
        summary: "Action Submittal Approval Step",
        description:
          "Record approval, rejection, or revision request on an active approval step, advancing the review chain or resolving the submittal.",
        params: SubmittalStepActionParamsSchema,
        body: ActionApprovalStepSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id, stepId } = SubmittalStepActionParamsSchema.parse(
        request.params,
      );
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = ActionApprovalStepSchema.parse(request.body);

      const result = await SubmittalWorkflowService.takeApprovalAction(
        id,
        stepId,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }
      if ("error" in result && result.error === "STEP_NOT_FOUND") {
        return sendNotFound(reply, "Approval Step");
      }
      if ("error" in result && result.error === "INVALID_STEP_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STEP_STATE",
          result.message || "Step not open for action",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Create new submittal revision
  fastify.post(
    "/:id/revisions",
    {
      schema: {
        tags: submittalTags,
        summary: "Create Submittal Revision",
        description:
          "Create a new revision (e.g., SUB-001.R2) from a submittal requiring revision or resubmittal.",
        params: idParamSchema,
        body: CreateRevisionSchema.optional(),
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateRevisionSchema.parse(request.body || {});

      const result = await SubmittalWorkflowService.createRevision(
        id,
        tenantId,
        userId,
        body?.notes,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendCreated(reply, result.data);
    },
  );

  // Get revision history
  fastify.get(
    "/:id/history",
    {
      schema: {
        tags: submittalTags,
        summary: "Get Submittal History",
        description:
          "Retrieve complete revision history, predecessor submittal, and revision chain.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalWorkflowService.getSubmittalHistory(
        id,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Add distribution entry
  fastify.post(
    "/:id/distribution",
    {
      schema: {
        tags: submittalTags,
        summary: "Add Submittal Distribution",
        description:
          "Add a team member or external contact to the submittal distribution list.",
        params: idParamSchema,
        body: AddDistributionSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = AddDistributionSchema.parse(request.body);

      const result = await SubmittalWorkflowService.addDistribution(
        id,
        tenantId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendCreated(reply, result.data);
    },
  );

  // Remove distribution entry
  fastify.delete(
    "/distribution/:distId",
    {
      schema: {
        tags: submittalTags,
        summary: "Remove Submittal Distribution",
        description:
          "Remove an entry from the submittal distribution recipient list.",
        params: SubmittalDistParamsSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { distId } = SubmittalDistParamsSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalWorkflowService.removeDistribution(
        distId,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Distribution entry");
      }

      return sendNoContent(reply);
    },
  );

  // Submittal Attachments

  // Upload or create Submittal attachment
  fastify.post(
    "/:id/attachments",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: submittalTags,
        summary: "Upload Submittal Attachment",
        description:
          "Upload a file or register an attachment for a submittal. Supports multipart/form-data with a file and optional description, or JSON payload.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      if (typeof request.isMultipart === "function" && request.isMultipart()) {
        const fileData = await request.file();
        if (!fileData) {
          return sendBadRequest(
            reply,
            "MISSING_FILE",
            "File is required for upload",
          );
        }

        const fields: Record<string, string> = {};
        for (const [key, field] of Object.entries(fileData.fields)) {
          if (field && typeof field === "object" && "value" in field) {
            fields[key] = String(field.value);
          }
        }

        let result;
        try {
          result = await SubmittalService.uploadSubmittalAttachment({
            submittalId: id,
            tenantId,
            userId,
            filename: fileData.filename,
            mimetype: fileData.mimetype,
            stream: fileData.file,
            description: fields.description,
          });
        } catch (err) {
          if (err instanceof UploadSecurityError) {
            return sendUploadSecurityError(reply, err);
          }
          throw err;
        }

        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Submittal");
        }

        return sendCreated(reply, result.data);
      }

      // JSON body support
      const body = CreateSubmittalAttachmentSchema.parse(request.body);
      const result = await SubmittalService.createSubmittalAttachment({
        submittalId: id,
        tenantId,
        userId,
        ...body,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendCreated(reply, result.data);
    },
  );

  // List attachments for a Submittal
  fastify.get(
    "/:id/attachments",
    {
      schema: {
        tags: submittalTags,
        summary: "List Submittal Attachments",
        description: "Retrieve all active attachments for a submittal.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.getSubmittalAttachments(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Download a Submittal attachment
  fastify.get(
    "/:id/attachments/:attachmentId/download",
    {
      schema: {
        tags: submittalTags,
        summary: "Download Submittal Attachment",
        description: "Download the physical file of a submittal attachment.",
        params: SubmittalAttachmentParamSchema,
      },
    },
    async (request, reply) => {
      const { id, attachmentId } = SubmittalAttachmentParamSchema.parse(
        request.params,
      );
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.getSubmittalAttachmentFileStream({
        submittalId: id,
        attachmentId,
        tenantId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Attachment");
      }
      if (result.error === "PHYSICAL_FILE_MISSING") {
        return sendNotFound(reply, "Physical File");
      }
      if (!result.data) {
        return sendNotFound(reply, "Attachment");
      }

      const { stream, redirectUrl, filename, mimeType } = result.data;

      if (redirectUrl) {
        return reply.redirect(redirectUrl);
      }

      if (!stream) {
        return sendNotFound(reply, "Physical File");
      }

      reply.header("Content-Type", mimeType);
      reply.header(
        "Content-Disposition",
        `attachment; filename="${encodeURIComponent(filename)}"`,
      );
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("X-Frame-Options", "DENY");
      reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
      reply.header("Cache-Control", "private, max-age=3600");

      return reply.send(stream);
    },
  );

  // Delete a Submittal attachment
  fastify.delete(
    "/:id/attachments/:attachmentId",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: submittalTags,
        summary: "Delete Submittal Attachment",
        description: "Soft-delete an attachment from a submittal.",
        params: SubmittalAttachmentParamSchema,
      },
    },
    async (request, reply) => {
      const { id, attachmentId } = SubmittalAttachmentParamSchema.parse(
        request.params,
      );
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await SubmittalService.deleteSubmittalAttachment({
        submittalId: id,
        attachmentId,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Attachment");
      }

      return sendNoContent(reply);
    },
  );
};
