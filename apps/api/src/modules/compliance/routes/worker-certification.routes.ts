import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import * as WorkerCertificationService from "../services/worker-certification.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const categoryEnum = z.enum([
  "osha",
  "crane",
  "welding",
  "electrical",
  "plumbing",
  "cdl",
  "first_aid",
  "forklift",
  "rigging",
  "scaffold",
  "confined_space",
  "hazmat",
  "other",
]);

const createCertSchema = z.object({
  workerId: z.string().uuid(),
  certName: z.string().min(1),
  certNumber: z.string().optional(),
  issuingBody: z.string().optional(),
  category: categoryEnum,
  issuedAt: z.string(),
  expiresAt: z.string().optional(),
  documentUrl: z.string().url().optional(),
  fileName: z.string().optional(),
  reminderDays: z.number().int().min(1).max(365).optional(),
  notes: z.string().optional(),
});

const updateCertSchema = createCertSchema
  .partial()
  .omit({ workerId: true })
  .extend({
    status: z
      .enum(["valid", "expiring_soon", "expired", "revoked", "pending_renewal"])
      .optional(),
  });

export const workerCertificationRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get("/worker/:workerId", async (request, reply) => {
    const { workerId } = z
      .object({ workerId: z.string().uuid() })
      .parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await WorkerCertificationService.getWorkerCertifications(
      workerId,
      tenantId,
    );

    return reply.send({
      success: true,
      data: result.data,
    });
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

    const result = await WorkerCertificationService.getCertificationById(
      id,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Certification not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/expiring", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result =
      await WorkerCertificationService.getExpiringCertifications(tenantId);

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createCertSchema.parse(request.body);

    const result = await WorkerCertificationService.createCertification({
      ...body,
      tenantId,
      userId: request.userId,
    });

    if (result.error === "WORKER_NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateCertSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await WorkerCertificationService.updateCertification(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Certification not found" },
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

    const result = await WorkerCertificationService.deleteCertification(
      id,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Certification not found" },
      });
    }

    return reply.status(204).send();
  });
};
