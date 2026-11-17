import {
  Role,
  createScheduleBaselineSchema,
  updateTaskDependenciesSchema,
  taskQuerySchema,
  baselineParamsSchema,
  taskDelaySimulationParamsSchema,
  taskDelaySimulationBodySchema,
} from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import * as TaskService from "@/modules/tasks/services/task.service.js";
import * as CpmService from "@/modules/tasks/services/cpm.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
  sendBadRequest,
} from "@/common/utils/response.util.js";

const createTaskSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().optional(),
  parentId: z.string().uuid().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  assignedTo: z.string().uuid().optional(),
  subcontractorId: z.string().uuid().optional(),
});

const updateTaskSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  status: z.enum(["pending", "in_progress", "completed", "blocked"]).optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  assignedTo: z.string().uuid().optional(),
  estimatedHours: z.number().optional(),
  actualHours: z.number().optional(),
});

export const taskRoutes: FastifyPluginAsync = async (fastify) => {
  // --- CPM & SCHEDULE BASELINES ---
  fastify.get(
    "/projects/:projectId/cpm",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await CpmService.getProjectCPM(projectId, tenantId);

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/critical-path",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await CpmService.getProjectCriticalPath(
        projectId,
        tenantId,
      );

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/tasks/:taskId/simulate-delay",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId, taskId } = taskDelaySimulationParamsSchema.parse(
        request.params,
      );
      const { additionalDays } = taskDelaySimulationBodySchema.parse(
        request.body,
      );
      const tenantId = requireTenantId(request);

      const result = await CpmService.simulateTaskDelay(
        projectId,
        tenantId,
        taskId,
        additionalDays,
      );

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/baselines",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await CpmService.getScheduleBaselines(projectId, tenantId);

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/baselines",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createScheduleBaselineSchema.parse(request.body);

      const result = await CpmService.captureScheduleBaseline(
        projectId,
        tenantId,
        userId,
        body,
      );

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/baselines/:baselineId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId, baselineId } = baselineParamsSchema.parse(
        request.params,
      );
      const tenantId = requireTenantId(request);

      const result = await CpmService.getScheduleBaselineById(
        projectId,
        tenantId,
        baselineId,
      );

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/baselines/:baselineId/compare",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId, baselineId } = baselineParamsSchema.parse(
        request.params,
      );
      const tenantId = requireTenantId(request);

      const result = await CpmService.compareScheduleBaseline(
        projectId,
        tenantId,
        baselineId,
      );

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/projects/:projectId/baselines/:baselineId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { projectId, baselineId } = baselineParamsSchema.parse(
        request.params,
      );
      const tenantId = requireTenantId(request);

      const result = await CpmService.deleteScheduleBaseline(
        projectId,
        tenantId,
        baselineId,
      );

      if ("error" in result) {
        return sendNotFound(reply, result.resource);
      }

      return sendNoContent(reply);
    },
  );

  // --- TASK MANAGEMENT ---
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = taskQuerySchema.parse(request.query || {});

      const result = await TaskService.getProjectTasks(
        projectId,
        tenantId,
        query,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.resource || "Project");
      }

      reply
        .header("x-total-count", String(result.pagination.total))
        .header("x-page", String(result.pagination.page))
        .header("x-limit", String(result.pagination.limit))
        .header("x-total-pages", String(result.pagination.totalPages));

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/bulk-import",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = z.array(createTaskSchema).parse(request.body);

      if (body.length === 0) {
        return sendCreated(reply, { count: 0 });
      }

      const firstTask = body[0];
      if (!firstTask) {
        return sendCreated(reply, { count: 0 });
      }
      const projectId = firstTask.projectId;

      const result = await TaskService.bulkCreateTasks(
        tenantId,
        projectId,
        body,
      );
      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.resource || "Project");
      }
      return sendCreated(reply, { count: result.count });
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createTaskSchema.parse(request.body);

      const result = await TaskService.createTask({
        ...body,
        tenantId,
        userId,
      });

      if ("error" in result) {
        return sendNotFound(reply, result.resource || "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await TaskService.getTaskById(id, tenantId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.resource || "Task");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = updateTaskSchema.parse(request.body);

      const result = await TaskService.updateTask(id, tenantId, userId, body);

      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, result.resource || "Task");
        }
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          result.message || "Invalid update request",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/:id/progress",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const { progressPercent } = z
        .object({ progressPercent: z.number().int().min(0).max(100) })
        .parse(request.body);

      const result = await TaskService.updateTask(id, tenantId, userId, {
        progressPercent,
      });

      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, result.resource || "Task");
        }
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          result.message || "Invalid update request",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/:id/dependencies",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const { dependsOn } = updateTaskDependenciesSchema.parse(request.body);

      const result = await TaskService.updateTaskDependencies(
        id,
        tenantId,
        userId,
        dependsOn,
      );

      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, result.resource || "Task");
        }
        return sendBadRequest(
          reply,
          "CYCLIC_DEPENDENCY",
          result.message || "Invalid dependency configuration",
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

      const result = await TaskService.deleteTask(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/complete",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await TaskService.completeTask(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
