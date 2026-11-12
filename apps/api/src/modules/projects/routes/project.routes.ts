import { Permission } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import {
  requirePermissions,
  requireProjectAccess,
} from "@/plugins/rbac.plugin.js";
import * as ProjectService from "@/modules/projects/services/project.service.js";
import * as ProjectHealthService from "@/modules/projects/services/project-health.service.js";
import * as ScopeCreepService from "@/modules/projects/services/scope-creep.service.js";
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
  createProjectSchema,
  updateProjectSchema,
  projectListQuerySchema,
  unarchiveProjectSchema,
} from "@/modules/projects/schemas/project.schema.js";

export const projectRoutes: FastifyPluginAsync = async (fastify) => {
  // List projects
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);

    const { status, search, page, limit, includeArchived } =
      projectListQuerySchema.parse(request.query);

    const result = await ProjectService.getProjects({
      tenantId,
      status,
      search,
      includeArchived,
      page,
      limit,
    });

    return sendSuccess(reply, result);
  });

  // Get single project
  fastify.get(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireProjectAccess({ paramName: "id" }),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const project = await ProjectService.getProjectById(id, tenantId!);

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
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = z.array(createProjectSchema).parse(request.body);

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
      ],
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
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const body = updateProjectSchema.parse(request.body);

      const result = await ProjectService.updateProject(id, tenantId!, body);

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
        requirePermissions([Permission.DELETE_PROJECTS]),
        requireProjectAccess({ paramName: "id" }),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ProjectService.deleteProject(id, tenantId!);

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
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ProjectService.archiveProject(id, tenantId!);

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
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = unarchiveProjectSchema.safeParse(request.body);
      const targetStatus =
        body.success && body.data.status ? body.data.status : "active";

      const result = await ProjectService.unarchiveProject(
        id,
        tenantId!,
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
