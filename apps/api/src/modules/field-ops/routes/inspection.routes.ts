import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as InspectionService from "../services/inspection.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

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
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const queryResult = getInspectionsQuerySchema.safeParse(request.query);
    if (!queryResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query parameters",
        },
      });
    }

    const result = await InspectionService.getInspections(
      projectId,
      tenantId,
      queryResult.data,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await InspectionService.getInspectionById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Inspection not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createInspectionSchema.parse(request.body);

    const result = await InspectionService.createInspection({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateInspectionSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await InspectionService.updateInspection(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Inspection not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/complete", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = completeInspectionSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await InspectionService.completeInspection(
      id,
      tenantId,
      body,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Inspection not found or not in a completable status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await InspectionService.deleteInspection(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Inspection not found" },
      });
    }

    return reply.status(204).send();
  });
};
