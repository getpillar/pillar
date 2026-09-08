import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import * as PermitService from "@/modules/permits/services/permit.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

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
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = request.query as Record<string, string>;

      const result = await PermitService.getProjectPermits(
        projectId,
        tenantId,
        query,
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

      const result = await PermitService.getPermitById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Permit");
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = createPermitSchema.parse(request.body);

      const result = await PermitService.createPermit({
        ...body,
        tenantId,
      });

      if (result.error === "PROJECT_NOT_FOUND") {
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updatePermitSchema.parse(request.body);

      const result = await PermitService.updatePermit(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Permit");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/submit",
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

      const result = await PermitService.submitPermit(id, tenantId);

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Permit not found or not in pending status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/approve",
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
      const body = request.body as {
        permitNumber?: string;
        expiresAt?: string;
      };

      const result = await PermitService.approvePermit(id, tenantId, body);

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Permit not found or not in valid status for approval",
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

      const result = await PermitService.deletePermit(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Permit");
      }

      return sendNoContent(reply);
    },
  );

  fastify.get(
    "/expiring",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await PermitService.getExpiringPermits(tenantId);

      return sendSuccess(reply, result.data);
    },
  );
};
