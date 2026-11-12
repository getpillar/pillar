import { Role } from "@pillar/shared";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  addProjectMemberSchema,
  createProjectContactSchema,
  projectDirectoryQuerySchema,
  projectMemberListQuerySchema,
  projectMemberParamSchema,
  updateProjectContactSchema,
} from "@/modules/projects/schemas/project.schema.js";
import * as DirectoryService from "@/modules/projects/services/directory.service.js";
import { setPaginationHeaders } from "@/modules/projects/services/projects.util.js";
import {
  requireRoles,
  requireProjectAccess,
  verifyUserProjectAccess,
} from "@/plugins/rbac.plugin.js";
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

const directoryTags = ["Projects", "Directory"];

async function verifyContactAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  id: string,
  tenantId: string,
) {
  const contactResult = await DirectoryService.getProjectContactById(
    id,
    tenantId,
  );
  if ("error" in contactResult) {
    sendNotFound(reply, "Contact");
    return null;
  }

  const hasAccess = await verifyUserProjectAccess(
    request,
    reply,
    contactResult.data.projectId,
  );
  if (!hasAccess) {
    return null;
  }

  return contactResult.data;
}

export const directoryRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: directoryTags,
        summary: "Get Project Directory",
        params: projectIdParamSchema,
        querystring: projectDirectoryQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = projectDirectoryQuerySchema.parse(request.query ?? {});

      const result = await DirectoryService.getProjectDirectory(
        projectId,
        tenantId,
        query,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(reply, result.pagination);
      return reply.status(200).send({
        success: true as const,
        data: result.data,
        pagination: result.pagination,
        meta: result.pagination,
      });
    },
  );

  fastify.get(
    "/projects/:projectId/members",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: directoryTags,
        summary: "Get Project Members",
        params: projectIdParamSchema,
        querystring: projectMemberListQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = projectMemberListQuerySchema.parse(request.query ?? {});

      const result = await DirectoryService.getProjectMembers(
        projectId,
        tenantId,
        query,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(reply, result.data.pagination);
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
      schema: {
        tags: directoryTags,
        summary: "Add Project Member",
        params: projectIdParamSchema,
        body: addProjectMemberSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = addProjectMemberSchema.parse(request.body);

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
        return sendBadRequest(
          reply,
          "BAD_REQUEST",
          result.message ?? "Invalid member request",
        );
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
        requireRoles([Role.Owner, Role.Admin]),
        requireProjectAccess(),
      ],
      schema: {
        tags: directoryTags,
        summary: "Remove Project Member",
        params: projectMemberParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId, userId } = projectMemberParamSchema.parse(
        request.params,
      );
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
        return sendBadRequest(
          reply,
          "BAD_REQUEST",
          result.message ?? "Cannot remove member",
        );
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
      schema: {
        tags: directoryTags,
        summary: "Create Project Contact",
        body: createProjectContactSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createProjectContactSchema.parse(request.body);

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        body.projectId,
      );
      if (!hasAccess) {
        return;
      }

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
      schema: {
        tags: directoryTags,
        summary: "Update Project Contact",
        params: idParamSchema,
        body: updateProjectContactSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateProjectContactSchema.parse(request.body);

      const existing = await verifyContactAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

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
      schema: {
        tags: directoryTags,
        summary: "Delete Project Contact",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const existing = await verifyContactAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

      const result = await DirectoryService.deleteProjectContact(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Contact");
      }

      return sendNoContent(reply);
    },
  );
};
