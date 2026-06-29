import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  listQuerySchema,
  idParamSchema,
} from "../../../common/schemas/common.schema.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import * as ProjectService from "../services/project.service.js";
import * as ScopeCreepService from "../services/scope-creep.service.js";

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
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const { status, search, page, limit } = listQuerySchema.parse(
      request.query,
    );

    const cacheKey = fastify.cache.generateListCacheKey("projects", tenantId, { status, search, page, limit });
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached });
    }

    const result = await ProjectService.getProjects({
      tenantId,
      status,
      search,
      page,
      limit,
    });

    await fastify.cache.set(cacheKey, result, 60);

    return reply.send({
      success: true,
      data: result,
    });
  });

  // Get single project
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const cacheKey = `project:${tenantId}:${id}`;
    const cachedProject = await fastify.cache.get(cacheKey);
    if (cachedProject) {
      return reply.send({ success: true, data: cachedProject });
    }

    const project = await ProjectService.getProjectById(id, tenantId!);

    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    await fastify.cache.set(cacheKey, project);
    return reply.send({ success: true, data: project });
  });

  // Get project scope creep
  fastify.get("/:id/scope-creep", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    try {
      const data = await ScopeCreepService.getScopeCreepData(id, tenantId);
      return reply.send({ success: true, data });
    } catch (error: any) {
      if (error.message === "Project not found") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Project not found" },
        });
      }
      throw error;
    }
  });

  // Create project
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createProjectSchema.parse(request.body);

    const project = await ProjectService.createProject({
      ...body,
      tenantId,
      userId,
    });

    await fastify.cache.invalidateByPattern(`projects:${tenantId}:list:*`);

    return reply.status(201).send({ success: true, data: project });
  });

  // Update project
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const body = updateProjectSchema.parse(request.body);

    const project = await ProjectService.updateProject(id, tenantId!, body);

    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    await fastify.cache.del(`project:${tenantId}:${id}`);
    await fastify.cache.invalidateByPattern(`projects:${tenantId}:list:*`);
    return reply.send({ success: true, data: project });
  });

  // Delete project
  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const success = await ProjectService.deleteProject(id, tenantId!);

    if (!success) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    await fastify.cache.del(`project:${tenantId}:${id}`);
    await fastify.cache.invalidateByPattern(`projects:${tenantId}:list:*`);
    return reply.status(204).send();
  });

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
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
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
    const { getProjectHealth } = await import(
      "../services/project-health.service.js"
    );
    const healthResult = await getProjectHealth(id, tenantId);

    if (!healthResult) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    await fastify.cache.set(cacheKey, healthResult, 60);

    return reply.send({
      success: true,
      data: healthResult,
      cached: false,
    });
  });
};
