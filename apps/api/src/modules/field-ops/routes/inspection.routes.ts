import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as InspectionService from "@/modules/field-ops/services/inspection.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

const createInspectionSchema = z.object({
  projectId: z.string().uuid(),
  inspectionType: z.enum([
    "structural",
    "electrical",
    "plumbing",
    "fire_safety",
    "hvac",
    "roofing",
    "foundation",
    "final",
    "other",
  ]),
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  inspectorId: z.string().uuid().optional(),
  inspectorName: z.string().max(255).optional(),
  inspectorCompany: z.string().max(255).optional(),
  scheduledDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "Invalid date string",
  }), // ISO date
  scheduledTime: z.string().max(20).optional(),
  location: z.string().max(255).optional(),
  drawingRef: z.string().max(255).optional(),
  specSection: z.string().max(100).optional(),
});

const updateInspectionSchema = createInspectionSchema
  .partial()
  .omit({ projectId: true })
  .extend({
    status: z
      .enum([
        "scheduled",
        "in_progress",
        "passed",
        "failed",
        "needs_reinspection",
        "cancelled",
      ])
      .optional(),
    result: z.enum(["pass", "fail", "conditional_pass"]).optional(),
    findings: z.string().optional(),
    deficiencies: z.string().optional(),
    correctiveActions: z.string().optional(),
    costImpact: z.boolean().optional(),
    scheduleImpact: z.boolean().optional(),
    estimatedCost: z.number().optional(),
    delayDays: z.number().int().optional(),
    reportUrl: z.string().url().optional(),
    photoUrls: z.array(z.string().url()).optional(),
  });

const completeInspectionSchema = z.object({
  result: z.enum(["pass", "fail", "conditional_pass"]),
  findings: z.string().optional(),
  deficiencies: z.string().optional(),
  correctiveActions: z.string().optional(),
  costImpact: z.boolean().optional(),
  scheduleImpact: z.boolean().optional(),
  estimatedCost: z.number().optional(),
  delayDays: z.number().int().optional(),
  photoUrls: z.array(z.string().url()).optional(),
  requirePhotoEvidence: z.boolean().optional(),
});

const getInspectionsQuerySchema = z.object({
  status: z
    .enum([
      "scheduled",
      "in_progress",
      "passed",
      "failed",
      "needs_reinspection",
      "cancelled",
    ])
    .optional(),
  type: z
    .enum([
      "structural",
      "electrical",
      "plumbing",
      "fire_safety",
      "hvac",
      "roofing",
      "foundation",
      "final",
      "other",
    ])
    .optional(),
});

export const inspectionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const queryResult = getInspectionsQuerySchema.safeParse(request.query);
      if (!queryResult.success) {
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          "Invalid query parameters",
        );
      }

      const result = await InspectionService.getInspections(
        projectId,
        tenantId,
        queryResult.data,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await InspectionService.getInspectionById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Inspection");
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

      const body = createInspectionSchema.parse(request.body);

      const result = await InspectionService.createInspection({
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
      const body = updateInspectionSchema.parse(request.body);

      const result = await InspectionService.updateInspection(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Inspection");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/templates",
    { preHandler: [requireTenant] },
    async (_request, reply) => {
      const result = await InspectionService.getInspectionTemplates();
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/from-template",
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

      const schema = z.object({
        projectId: z.string().uuid(),
        templateId: z.string(),
        scheduledDate: z.string(),
        location: z.string().optional(),
        inspectorName: z.string().optional(),
        inspectorCompany: z.string().optional(),
      });

      const body = schema.parse(request.body);

      const result = await InspectionService.createInspectionFromTemplate({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "TEMPLATE_NOT_FOUND") {
        return sendNotFound(reply, "Inspection template");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/complete",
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
      const body = completeInspectionSchema.parse(request.body);

      const result = await InspectionService.completeInspection(
        id,
        tenantId,
        body,
      );

      if (result.error === "PHOTOS_REQUIRED") {
        return sendBadRequest(
          reply,
          "PHOTOS_REQUIRED",
          result.message || "Photo evidence is required for passing inspection",
        );
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Inspection not found or not in a completable status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/co-readiness",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await InspectionService.getProjectCOReadiness(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/external-inspectors",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await InspectionService.getThirdPartyInspectorSummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/reinspection",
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

      const reinspectionSchema = z.object({
        scheduledDate: z.string(),
        notes: z.string().optional(),
      });

      const body = reinspectionSchema.parse(request.body);

      const result = await InspectionService.requestReinspection(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Inspection");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Inspection is not in a failed or reinspection state",
        );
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

      const result = await InspectionService.deleteInspection(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Inspection");
      }

      return sendNoContent(reply);
    },
  );
};
