import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as DirectoryService from "@/modules/projects/services/directory.service.js";
import { requireRoles, requireProjectAccess } from "@/plugins/rbac.plugin.js";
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

const createContactSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1),
  company: z.string().optional().nullable(),
  role: z.string().min(1),
  email: z.preprocess(
    (val) => (val === "" ? null : val),
    z.string().email().optional().nullable(),
  ),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isPrimary: z.boolean().default(false),
});

const updateContactSchema = z.object({
  name: z.string().min(1).optional(),
  company: z.string().optional().nullable(),
  role: z.string().min(1).optional(),
  email: z.preprocess(
    (val) => (val === "" ? null : val),
    z.string().email().optional().nullable(),
  ),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isPrimary: z.boolean().optional(),
});

export const directoryRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant, requireUser, requireProjectAccess()] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = z
        .object({
          page: z.coerce.number().int().min(1).optional(),
          limit: z.coerce.number().int().min(1).max(100).optional(),
          type: z
            .enum(["all", "project_contact", "subcontractor", "team_member"])
            .optional(),
        })
        .parse(request.query || {});

      const result = await DirectoryService.getProjectDirectory(
        projectId,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/projects/:projectId/members",
    { preHandler: [requireTenant, requireUser, requireProjectAccess()] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = z
        .object({
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .parse(request.query || {});

      const result = await DirectoryService.getProjectMembers(
        projectId,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/members",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        requireProjectAccess(),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = z
        .object({
          userId: z.string().uuid(),
          role: z.string().min(1).default("member"),
        })
        .parse(request.body);

      const result = await DirectoryService.addProjectMember({
        tenantId,
        projectId,
        userId: body.userId,
        role: body.role,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.message ?? "Project");
      }
      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", result.message);
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.delete(
    "/projects/:projectId/members/:userId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        requireProjectAccess(),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const { userId } = z
        .object({ userId: z.string().uuid() })
        .parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DirectoryService.removeProjectMember({
        tenantId,
        projectId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.message ?? "Project Member");
      }
      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", result.message);
      }

      return sendNoContent(reply);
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
      const userId = requireUserId(request);

      const body = createContactSchema.parse(request.body);

      const result = await DirectoryService.createProjectContact({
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateContactSchema.parse(request.body);

      const result = await DirectoryService.updateProjectContact(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Contact");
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

      const result = await DirectoryService.deleteProjectContact(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Contact");
      }

      return sendNoContent(reply);
    },
  );
};
