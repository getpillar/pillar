import {
  Role,
  createScheduleBaselineSchema,
  createTaskSchema,
  updateTaskSchema,
  bulkCreateTaskSchema,
  updateTaskProgressSchema,
  updateTaskDependenciesSchema,
  taskQuerySchema,
  baselineParamsSchema,
  taskDelaySimulationParamsSchema,
  taskDelaySimulationBodySchema,
} from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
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
  sendForbidden,
} from "@/common/utils/response.util.js";

const taskTags = ["Tasks"];
const cpmTags = ["Tasks", "CPM & Baselines"];

export const taskRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // --- CPM & SCHEDULE BASELINES ---
  fastify.get(
    "/projects/:projectId/cpm",
    {
      schema: {
        tags: cpmTags,
        summary: "Get Project CPM Analysis",
        description:
          "Performs Critical Path Method analysis on all active tasks within a project to determine critical paths, earliest/latest dates, and total duration.",
        params: projectIdParamSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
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
    {
      schema: {
        tags: cpmTags,
        summary: "Get Project Critical Path Tasks",
        description:
          "Retrieves only tasks on the critical path along with project start, finish, and total duration in days.",
        params: projectIdParamSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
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
    {
      schema: {
        tags: cpmTags,
        summary: "Simulate Task Delay Impact",
        description:
          "Simulates a duration extension on a task and evaluates cascading project impact, float consumption, and critical path changes.",
        params: taskDelaySimulationParamsSchema,
        body: taskDelaySimulationBodySchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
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
    {
      schema: {
        tags: cpmTags,
        summary: "List Schedule Baselines",
        description:
          "Retrieves all captured schedule baselines for a project ordered by creation date descending.",
        params: projectIdParamSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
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
      schema: {
        tags: cpmTags,
        summary: "Capture Schedule Baseline",
        description:
          "Captures a point-in-time snapshot of the current project schedule and task dates as a baseline.",
        params: projectIdParamSchema,
        body: createScheduleBaselineSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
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
    {
      schema: {
        tags: cpmTags,
        summary: "Get Schedule Baseline by ID",
        description:
          "Retrieves a specific schedule baseline including its task schedule snapshot.",
        params: baselineParamsSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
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
    {
      schema: {
        tags: cpmTags,
        summary: "Compare Schedule Baseline",
        description:
          "Computes schedule variance between a captured baseline and current task dates, identifying delayed, accelerated, and on-schedule tasks.",
        params: baselineParamsSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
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
      schema: {
        tags: cpmTags,
        summary: "Delete Schedule Baseline",
        description: "Soft-deletes a project schedule baseline.",
        params: baselineParamsSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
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
    {
      schema: {
        tags: taskTags,
        summary: "List Project Tasks",
        description:
          "Retrieve tasks for a project with optional filtering by status, priority, assignee, subcontractor, parent, text search, sorting, and pagination.",
        params: projectIdParamSchema,
        querystring: taskQuerySchema.optional(),
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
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
      schema: {
        tags: taskTags,
        summary: "Bulk Import Tasks",
        description:
          "Imports multiple tasks in bulk for a project with tenant isolation and parent validation.",
        body: bulkCreateTaskSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = bulkCreateTaskSchema.parse(request.body);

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
      schema: {
        tags: taskTags,
        summary: "Create Task",
        description:
          "Creates a new task in a project with tenant validation, auto-assignment heuristics, and dependency cycle prevention.",
        body: createTaskSchema,
      },
      preHandler: [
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
        userRole: request.userRole,
      });

      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, result.resource || "Project");
        }
        if (result.error === "FORBIDDEN") {
          return sendForbidden(
            reply,
            "FORBIDDEN",
            result.message || "You do not have access to this project",
          );
        }
        return sendBadRequest(
          reply,
          result.message?.includes("cycle") ||
            result.message?.includes("dependency")
            ? "CYCLIC_DEPENDENCY"
            : "VALIDATION_ERROR",
          result.message || "Invalid task request",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      schema: {
        tags: taskTags,
        summary: "Get Task by ID",
        description:
          "Retrieves a specific task by ID including assignee, subcontractor, parent task, and active subtasks.",
        params: idParamSchema,
      },
      preHandler: [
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
      schema: {
        tags: taskTags,
        summary: "Update Task",
        description:
          "Updates task properties including title, status, priority, dates, assignment, estimated hours, and WBS.",
        params: idParamSchema,
        body: updateTaskSchema,
      },
      preHandler: [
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
          result.message?.includes("cycle") ||
            result.message?.includes("dependency")
            ? "CYCLIC_DEPENDENCY"
            : "VALIDATION_ERROR",
          result.message || "Invalid update request",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/:id/progress",
    {
      schema: {
        tags: taskTags,
        summary: "Update Task Progress",
        description: "Updates the completion percentage (0-100) of a task.",
        params: idParamSchema,
        body: updateTaskProgressSchema,
      },
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const { progressPercent } = updateTaskProgressSchema.parse(request.body);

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
      schema: {
        tags: taskTags,
        summary: "Update Task Dependencies",
        description:
          "Updates dependencies for a task with topological DAG cycle prevention and automatic critical path recalculation.",
        params: idParamSchema,
        body: updateTaskDependenciesSchema,
      },
      preHandler: [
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
      schema: {
        tags: taskTags,
        summary: "Delete Task",
        description: "Soft-deletes a task from a project.",
        params: idParamSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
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
      schema: {
        tags: taskTags,
        summary: "Mark Task Complete",
        description:
          "Marks a task as completed (status: completed, progressPercent: 100, completedAt: now) and notifies assignees.",
        params: idParamSchema,
      },
      preHandler: [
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
