import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as TimelineService from "@/modules/projects/services/timeline.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";

const taskIdParamSchema = z.object({
  taskId: z.string().uuid("Invalid task ID"),
});

export const timelineRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await TimelineService.getTimelineData(projectId, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/tasks/:taskId/dates",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { startDate, dueDate } = request.body as {
        startDate?: string;
        dueDate?: string;
      };

      const result = await TimelineService.updateTaskDates({
        taskId,
        tenantId,
        startDate,
        dueDate,
      });

      if (result.error === "INVALID_INPUT") {
        return sendBadRequest(
          reply,
          "INVALID_INPUT",
          "Provide startDate or dueDate",
        );
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/tasks/:taskId/dependencies",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { dependsOn } = request.body as { dependsOn: string[] };

      const result = await TimelineService.updateTaskDependencies({
        taskId,
        tenantId,
        dependsOn,
      });

      if (result.error === "INVALID_INPUT") {
        return sendBadRequest(
          reply,
          "INVALID_INPUT",
          "dependsOn must be an array",
        );
      }

      if (result.error === "INVALID_DEPENDENCIES") {
        return sendBadRequest(
          reply,
          "INVALID_DEPENDENCIES",
          "Some dependency IDs are invalid",
        );
      }

      if (result.error === "CIRCULAR_DEPENDENCY") {
        return sendBadRequest(
          reply,
          "CIRCULAR_DEPENDENCY",
          "Task cannot depend on itself",
        );
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/tasks/:taskId/progress",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { progress } = request.body as { progress: number };

      const result = await TimelineService.updateTaskProgress({
        taskId,
        tenantId,
        progress,
      });

      if (result.error === "INVALID_INPUT") {
        return sendBadRequest(reply, "INVALID_INPUT", "Progress must be 0-100");
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task or already completed");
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

      const result = await TimelineService.getCriticalPath(projectId, tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/overdue",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await TimelineService.getOverdueTasks(projectId, tenantId);

      return sendSuccess(reply, result.data);
    },
  );
};
