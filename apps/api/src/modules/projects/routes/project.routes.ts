import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  listQuerySchema,
  idParamSchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import * as ProjectService from "@/modules/projects/services/project.service.js";
import * as ScopeCreepService from "@/modules/projects/services/scope-creep.service.js";
import { requireTenant, requireUser } from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
} from "@/common/utils/response.util.js";

const createProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  projectType: z
    .enum([
      "residential",
      "commercial",
      "renovation",
      "land_development",
      "mixed_use",
    ])
    .optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  startDate: z.string().optional(),
  estimatedEnd: z.string().optional(),
  budget: z.number().optional(),
  currency: z.string().optional(),
});

const updateProjectSchema = createProjectSchema.partial().extend({
  status: z
    .enum(["planning", "active", "on_hold", "completed", "cancelled"])
    .optional(),
});

export const projectRoutes: FastifyPluginAsync = async (fastify) => {
  // List projects
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const { status, search, page, limit } = listQuerySchema.parse(
      request.query,
    );

    const cacheKey = fastify.cache.generateListCacheKey("projects", tenantId, {
      status,
      search,
      page,
      limit,
    });
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return sendSuccess(reply, cached);
    }

    const result = await ProjectService.getProjects({
      tenantId,
      status,
      search,
      page,
      limit,
    });

    await fastify.cache.set(cacheKey, result, 60);

    return sendSuccess(reply, result);
  });

  // Get single project
  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const cacheKey = `project:${tenantId}:${id}`;
      const cachedProject = await fastify.cache.get(cacheKey);
      if (cachedProject) {
        return sendSuccess(reply, cachedProject);
      }

      const project = await ProjectService.getProjectById(id, tenantId!);

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      await fastify.cache.set(cacheKey, project);
      return sendSuccess(reply, project);
    },
  );

  // Get project scope creep
  fastify.get(
    "/:id/scope-creep",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      try {
        const data = await ScopeCreepService.getScopeCreepData(id, tenantId);
        return sendSuccess(reply, data);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (error: any) {
        if (error.message === "Project not found") {
          return sendNotFound(reply, "Project");
        }
        throw error;
      }
    },
  );

  // Bulk import projects
  fastify.post(
    "/bulk-import",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles(["admin", "owner", "manager"]),
      ],
    },
    async (request, reply) => {
      const tenantId = request.tenantId!;
      const userId = request.userId!;

      const body = z.array(createProjectSchema).parse(request.body);

      const result = await ProjectService.bulkCreateProjects(
        tenantId,
        userId,
        body,
      );

      await fastify.cache.invalidateByPattern(`projects:${tenantId}:*`);
      return sendCreated(reply, { count: result.count });
    },
  );

  // Create project
  fastify.post(
    "/",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = request.tenantId!;
      const userId = request.userId!;

      const body = createProjectSchema.parse(request.body);

      const project = await ProjectService.createProject({
        ...body,
        tenantId,
        userId,
      });

      await fastify.cache.invalidateByPattern(`projects:${tenantId}:list:*`);

      return sendCreated(reply, project);
    },
  );

  // Update project
  fastify.patch(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const body = updateProjectSchema.parse(request.body);

      const project = await ProjectService.updateProject(id, tenantId!, body);

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      await fastify.cache.del(`project:${tenantId}:${id}`);
      await fastify.cache.invalidateByPattern(`projects:${tenantId}:list:*`);
      return sendSuccess(reply, project);
    },
  );

  // Delete project
  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const success = await ProjectService.deleteProject(id, tenantId!);

      if (!success) {
        return sendNotFound(reply, "Project");
      }

      await fastify.cache.del(`project:${tenantId}:${id}`);
      await fastify.cache.invalidateByPattern(`projects:${tenantId}:list:*`);
      return reply.status(204).send();
    },
  );

  // Get project dashboard/summary
  fastify.get("/:id/dashboard", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const cacheKey = `tenant:${tenantId}:project:${id}:dashboard`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached, cached: true });
    }

    const summary = await ProjectService.getProjectDashboard(id, tenantId);

    if (!summary) {
      return sendNotFound(reply, "Project");
    }

    await fastify.cache.set(cacheKey, summary, 60);

    return reply.send({
      success: true,
      data: summary,
      cached: false,
    });
  });

  // Get project health score
  fastify.get("/:id/health", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const cacheKey = `tenant:${tenantId}:project:${id}:health`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached, cached: true });
    }

    // Use our new health service
    const { getProjectHealth } =
      await import("@/modules/projects/services/project-health.service.js");
    const healthResult = await getProjectHealth(id, tenantId);

    if (!healthResult) {
      return sendNotFound(reply, "Project");
    }

    await fastify.cache.set(cacheKey, healthResult, 60);

    return reply.send({
      success: true,
      data: healthResult,
      cached: false,
    });
  });
};
