import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import * as WorkerCertificationService from "@/modules/compliance/services/worker-certification.service.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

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
  fastify.get(
    "/worker/:workerId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { workerId } = z
        .object({ workerId: z.string().uuid() })
        .parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WorkerCertificationService.getWorkerCertifications(
        workerId,
        tenantId,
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

      const result = await WorkerCertificationService.getCertificationById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Certification");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/expiring",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result =
        await WorkerCertificationService.getExpiringCertifications(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = createCertSchema.parse(request.body);

      const result = await WorkerCertificationService.createCertification({
        ...body,
        tenantId,
        userId: requireUserId(request),
      });

      if (result.error === "WORKER_NOT_FOUND") {
        return sendNotFound(reply, "Worker");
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateCertSchema.parse(request.body);

      const result = await WorkerCertificationService.updateCertification(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Certification");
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

      const result = await WorkerCertificationService.deleteCertification(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Certification");
      }

      return sendNoContent(reply);
    },
  );
};
