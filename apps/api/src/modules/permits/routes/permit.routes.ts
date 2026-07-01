import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import * as PermitService from "../services/permit.service.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";

const createPermitSchema = z.object({
  projectId: z.string().uuid(),
  permitType: z.string().min(1),
  permitNumber: z.string().optional(),
  issuingAgency: z.string().optional(),
  submittedAt: z.string().optional(),
  expiresAt: z.string().optional(),
  fees: z.number().optional(),
  notes: z.string().optional(),
  applicationUrl: z.string().url().optional(),
  reminderDays: z.number().int().min(1).max(365).optional(),
});

const updatePermitSchema = createPermitSchema
  .partial()
  .omit({ projectId: true })
  .extend({
    status: z
      .enum([
        "pending",
        "submitted",
        "under_review",
        "approved",
        "rejected",
        "expired",
      ])
      .optional(),
    approvedAt: z.string().optional(),
    approvalUrl: z.string().url().optional(),
  });

export const permitRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", { preHandler: [requireTenant] }, async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const query = request.query as Record<string, string>;

    const result = await PermitService.getProjectPermits(
      projectId,
      tenantId,
      query,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await PermitService.getPermitById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Permit not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const body = createPermitSchema.parse(request.body);

    const result = await PermitService.createPermit({
      ...body,
      tenantId,
    });

    if (result.error === "PROJECT_NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const body = updatePermitSchema.parse(request.body);

    const result = await PermitService.updatePermit(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Permit not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/submit", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await PermitService.submitPermit(id, tenantId);

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Permit not found or not in pending status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/approve", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const body = request.body as {
      permitNumber?: string;
      expiresAt?: string;
    };

    const result = await PermitService.approvePermit(id, tenantId, body);

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Permit not found or not in valid status for approval",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await PermitService.deletePermit(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Permit not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.get("/expiring", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const result = await PermitService.getExpiringPermits(tenantId);

    return reply.send({
      success: true,
      data: result.data,
    });
  });
};
