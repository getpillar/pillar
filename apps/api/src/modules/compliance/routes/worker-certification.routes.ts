import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import * as WorkerCertificationService from "@/modules/compliance/services/worker-certification.service.js";
import {
  createCertSchema,
  updateCertSchema,
  workerIdParamSchema,
  listWorkerCertificationsQuerySchema,
} from "@/modules/compliance/schemas/worker-certification.schema.js";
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

export const workerCertificationRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/worker/:workerId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { workerId } = workerIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = listWorkerCertificationsQuerySchema.parse(
        request.query ?? {},
      );

      const result = await WorkerCertificationService.getWorkerCertifications(
        workerId,
        tenantId,
        query,
      );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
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
      const query = paginationQuerySchema.parse(request.query ?? {});

      const result = await WorkerCertificationService.getExpiringCertifications(
        tenantId,
        query,
      );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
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
