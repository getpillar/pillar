import { Permission, Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import {
  requirePermissions,
  requireProjectAccess,
  requireRoles,
} from "@/plugins/rbac.plugin.js";
import * as ProjectService from "@/modules/projects/services/project.service.js";
import * as ProjectHealthService from "@/modules/projects/services/project-health.service.js";
import * as ScopeCreepService from "@/modules/projects/services/scope-creep.service.js";
import {
  setPaginationHeaders,
  type PaginationMeta,
} from "@/modules/projects/services/projects.util.js";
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
import {
  bulkImportProjectsSchema,
  createProjectSchema,
  updateProjectSchema,
  projectListQuerySchema,
  unarchiveProjectSchema,
} from "@/modules/projects/schemas/project.schema.js";

const projectTags = ["Projects"];

export const projectRoutes: FastifyPluginAsync = async (fastify) => {
  // List projects
  fastify.get(
    "/",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: projectTags,
        summary: "List Projects",
        querystring: projectListQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { status, search, page, limit, includeArchived } =
        projectListQuerySchema.parse(request.query ?? {});

      const result = await ProjectService.getProjects({
        tenantId,
        status,
        search,
        includeArchived,
        page,
        limit,
        userId: request.userId,
        userRole: request.userRole,
      });

      const paginationMeta =
        result && typeof result === "object" && "meta" in result
          ? (result.meta as Partial<PaginationMeta>)
          : undefined;
      setPaginationHeaders(reply, paginationMeta);

      return sendSuccess(reply, result);
    },
  );

  // Get single project
  fastify.get(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Get Project by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const project = await ProjectService.getProjectById(id, tenantId);

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, project);
    },
  );

  // Get project scope creep
  fastify.get(
    "/:id/scope-creep",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Get Project Scope Creep Analysis",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ScopeCreepService.getScopeCreepData(id, tenantId);

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Bulk import projects
  fastify.post(
    "/bulk-import",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.WRITE_PROJECTS]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: projectTags,
        summary: "Bulk Import Projects",
        body: bulkImportProjectsSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = bulkImportProjectsSchema.parse(request.body);

      const result = await ProjectService.bulkCreateProjects(
        tenantId,
        userId,
        body,
      );

      return sendCreated(reply, { count: result.count });
    },
  );

  // Create project
  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.WRITE_PROJECTS]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: projectTags,
        summary: "Create Project",
        body: createProjectSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createProjectSchema.parse(request.body);

      const project = await ProjectService.createProject({
        ...body,
        tenantId,
        userId,
      });

      return sendCreated(reply, project);
    },
  );

  // Update project
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.WRITE_PROJECTS]),
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Update Project",
        params: idParamSchema,
        body: updateProjectSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const body = updateProjectSchema.parse(request.body);

      const result = await ProjectService.updateProject(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "INVALID_DATE_RANGE") {
        return sendBadRequest(
          reply,
          "INVALID_DATE_RANGE",
          result.message ||
            "Estimated end date cannot be earlier than start date",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Delete project
  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
        requirePermissions([Permission.DELETE_PROJECTS]),
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Delete Project",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ProjectService.deleteProject(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "ACTIVE_FINANCIAL_OBLIGATIONS") {
        return sendBadRequest(
          reply,
          result.error,
          result.message ||
            "Cannot delete project with active financial obligations",
        );
      }

      return sendNoContent(reply);
    },
  );

  // Archive project
  fastify.post(
    "/:id/archive",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.WRITE_PROJECTS]),
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Archive Project",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ProjectService.archiveProject(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Unarchive project
  fastify.post(
    "/:id/unarchive",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.WRITE_PROJECTS]),
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Unarchive Project",
        params: idParamSchema,
        body: unarchiveProjectSchema.optional(),
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = unarchiveProjectSchema.parse(request.body ?? {});
      const targetStatus = body.status ?? "active";

      const result = await ProjectService.unarchiveProject(
        id,
        tenantId,
        targetStatus,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Get project dashboard/summary
  fastify.get(
    "/:id/dashboard",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Get Project Dashboard Summary",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const summary = await ProjectService.getProjectDashboard(id, tenantId);

      if (!summary) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, summary);
    },
  );

  // Get project health score
  fastify.get(
    "/:id/health",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireProjectAccess({ paramName: "id" }),
      ],
      schema: {
        tags: projectTags,
        summary: "Get Project Health Score",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const healthResult = await ProjectHealthService.getProjectHealth(
        id,
        tenantId,
      );

      if (!healthResult) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, healthResult);
    },
  );
};
