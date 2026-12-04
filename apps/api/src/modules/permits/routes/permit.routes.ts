import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import {
  createPermitSchema,
  updatePermitSchema,
  approvePermitSchema,
  permitQuerySchema,
  expiringPermitQuerySchema,
  idParamSchema,
  projectIdParamSchema,
} from "@/modules/permits/schemas/permit.schema.js";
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

const permitTags = ["Permits"];

export const permitRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List permits for a project with query filtering & pagination
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: permitTags,
        summary:
          "List permits for a project with optional filters and pagination",
        params: projectIdParamSchema,
        querystring: permitQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = permitQuerySchema.parse(request.query ?? {});

      const result = await PermitService.getProjectPermits(
        projectId,
        tenantId,
        query,
      );

      reply.header("X-Total-Count", String(result.pagination.total));
      reply.header("X-Page", String(result.pagination.page));
      reply.header("X-Limit", String(result.pagination.limit));
      reply.header("X-Total-Pages", String(result.pagination.totalPages));

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  // 2. List expiring permits (Mounted BEFORE /:id to prevent route shadowing)
  fastify.get(
    "/expiring",
    {
      preHandler: [requireTenant],
      schema: {
        tags: permitTags,
        summary:
          "List approved permits expiring within a designated threshold window",
        querystring: expiringPermitQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = expiringPermitQuerySchema.parse(request.query ?? {});

      const result =
        request.userRole === Role.Owner || request.userRole === Role.Admin
          ? await PermitService.getExpiringPermits(tenantId, query)
          : await PermitService.getExpiringPermits(tenantId, query, {
              userId: request.userId,
              userRole: request.userRole,
            });

      reply.header("X-Total-Count", String(result.pagination.total));
      reply.header("X-Page", String(result.pagination.page));
      reply.header("X-Limit", String(result.pagination.limit));
      reply.header("X-Total-Pages", String(result.pagination.totalPages));

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  // 3. Get single permit by ID
  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: permitTags,
        summary: "Get a permit by ID",
        params: idParamSchema,
      },
    },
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

  // 4. Create a new permit
  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: permitTags,
        summary: "Create a new permit for a project",
        body: createPermitSchema,
      },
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

  // 5. Update permit details
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: permitTags,
        summary: "Update permit fields, lifecycle status, or dates",
        params: idParamSchema,
        body: updatePermitSchema,
      },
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

  // 6. Submit permit for review (lifecycle transition: pending -> submitted)
  fastify.post(
    "/:id/submit",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: permitTags,
        summary: "Submit permit to municipal authority (pending -> submitted)",
        params: idParamSchema,
      },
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

  // 7. Approve permit (lifecycle transition: submitted/under_review -> approved)
  fastify.post(
    "/:id/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: permitTags,
        summary:
          "Approve permit and optionally record permit number and expiration date",
        params: idParamSchema,
        body: approvePermitSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = approvePermitSchema.parse(request.body ?? {});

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

  // 8. Soft-delete a permit
  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: permitTags,
        summary: "Soft-delete a permit",
        params: idParamSchema,
      },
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
};
