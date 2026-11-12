import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as TimelineService from "@/modules/projects/services/timeline.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";

const taskIdParamSchema = z.object({
  taskId: z.string().uuid("Invalid task ID"),
});

const updateTaskDatesSchema = z
  .object({
    startDate: z.string().optional(),
    dueDate: z.string().optional(),
  })
  .refine(
    (data) => data.startDate !== undefined || data.dueDate !== undefined,
    {
      message: "Provide startDate or dueDate",
    },
  );

const updateTaskDependenciesSchema = z.object({
  dependsOn: z.array(z.string().uuid("Invalid dependency task ID")),
});

const updateTaskProgressSchema = z.object({
  progress: z
    .number({ required_error: "Progress is required" })
    .min(0, "Progress must be at least 0")
    .max(100, "Progress cannot exceed 100"),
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
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTaskDatesSchema.parse(request.body);

      const result = await TimelineService.updateTaskDates({
        taskId,
        tenantId,
        startDate: body.startDate,
        dueDate: body.dueDate,
      });

      if (result.error === "INVALID_INPUT") {
        return sendBadRequest(
          reply,
          "INVALID_INPUT",
          result.message || "Provide startDate or dueDate",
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
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTaskDependenciesSchema.parse(request.body);

      const result = await TimelineService.updateTaskDependencies({
        taskId,
        tenantId,
        dependsOn: body.dependsOn,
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
          result.message || "Task cannot depend on itself",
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
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTaskProgressSchema.parse(request.body);

      const result = await TimelineService.updateTaskProgress({
        taskId,
        tenantId,
        progress: body.progress,
      });

      if (result.error === "INVALID_INPUT") {
        return sendBadRequest(reply, "INVALID_INPUT", "Progress must be 0-100");
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task");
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

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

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

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
