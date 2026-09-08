import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
  createSubmittalSchema,
  updateSubmittalSchema,
  actionApprovalStepSchema,
  createRevisionSchema,
  addDistributionSchema,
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
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
  sendBadRequest,
} from "@/common/utils/response.util.js";

const stepActionParamsSchema = z.object({
  id: z.string().uuid(),
  stepId: z.string().uuid(),
});

const distParamsSchema = z.object({
  distId: z.string().uuid(),
});

export const submittalRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.getSubmittals(projectId, tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.getSubmittalById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createSubmittalSchema.parse(request.body);

      const result = await SubmittalService.createSubmittal({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = updateSubmittalSchema.parse(request.body);

      const result = await SubmittalService.updateSubmittal(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalService.deleteSubmittal(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendNoContent(reply);
    },
  );

  // ── Submittal Workflow Routes ─────────────────────────────────────────────

  fastify.post(
    "/:id/submit",
    {
      preHandler: [
        requireTenant,
        requireUser,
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

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          result.message || "Invalid state",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/approval-steps/:stepId/action",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id, stepId } = stepActionParamsSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = actionApprovalStepSchema.parse(request.body);

      const result = await SubmittalWorkflowService.takeApprovalAction(
        id,
        stepId,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }
      if (result.error === "STEP_NOT_FOUND") {
        return sendNotFound(reply, "Approval Step");
      }
      if (result.error === "INVALID_STEP_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STEP_STATE",
          result.message || "Step not open for action",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/revisions",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createRevisionSchema.parse(request.body || {});

      const result = await SubmittalWorkflowService.createRevision(
        id,
        tenantId,
        userId,
        body.notes,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/:id/history",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalWorkflowService.getSubmittalHistory(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/distribution",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const body = addDistributionSchema.parse(request.body);

      const result = await SubmittalWorkflowService.addDistribution(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Submittal");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.delete(
    "/distribution/:distId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { distId } = distParamsSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubmittalWorkflowService.removeDistribution(
        distId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Distribution entry");
      }

      return sendNoContent(reply);
    },
  );
};
