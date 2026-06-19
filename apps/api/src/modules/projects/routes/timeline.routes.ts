import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "../../../common/schemas/common.schema.js";
import * as TimelineService from "../services/timeline.service.js";

const taskIdParamSchema = z.object({
  taskId: z.string().uuid("Invalid task ID"),
});

export const timelineRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimelineService.getTimelineData(projectId, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.patch("/tasks/:taskId/dates", async (request, reply) => {
    const { taskId } = taskIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { startDate, dueDate } = request.body as {
      startDate?: string;
      dueDate?: string;
    };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimelineService.updateTaskDates({
      taskId,
      tenantId,
      startDate,
      dueDate,
    });

    if (result.error === "INVALID_INPUT") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_INPUT",
          message: "Provide startDate or dueDate",
        },
      });
    }

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Task not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.patch("/tasks/:taskId/dependencies", async (request, reply) => {
    const { taskId } = taskIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { dependsOn } = request.body as { dependsOn: string[] };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimelineService.updateTaskDependencies({
      taskId,
      tenantId,
      dependsOn,
    });

    if (result.error === "INVALID_INPUT") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_INPUT",
          message: "dependsOn must be an array",
        },
      });
    }

    if (result.error === "INVALID_DEPENDENCIES") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_DEPENDENCIES",
          message: "Some dependency IDs are invalid",
        },
      });
    }

    if (result.error === "CIRCULAR_DEPENDENCY") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "CIRCULAR_DEPENDENCY",
          message: "Task cannot depend on itself",
        },
      });
    }

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Task not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.patch("/tasks/:taskId/progress", async (request, reply) => {
    const { taskId } = taskIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { progress } = request.body as { progress: number };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimelineService.updateTaskProgress({
      taskId,
      tenantId,
      progress,
    });

    if (result.error === "INVALID_INPUT") {
      return reply.status(400).send({
        success: false,
        error: { code: "INVALID_INPUT", message: "Progress must be 0-100" },
      });
    }

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Task not found or already completed",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId/critical-path", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimelineService.getCriticalPath(projectId, tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId/overdue", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimelineService.getOverdueTasks(projectId, tenantId);

    return reply.send({ success: true, data: result.data });
  });
};
