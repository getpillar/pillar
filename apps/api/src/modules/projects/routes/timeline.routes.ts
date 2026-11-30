import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { Role } from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import {
  criticalPathQuerySchema,
  taskIdParamSchema,
  timelineQuerySchema,
  updateTaskDatesSchema,
  updateTaskDependenciesSchema,
  updateTaskProgressSchema,
} from "@/modules/projects/schemas/project.schema.js";
import * as TimelineService from "@/modules/projects/services/timeline.service.js";
import { setPaginationHeaders } from "@/modules/projects/services/projects.util.js";
import {
  requireProjectAccess,
  requireRoles,
  verifyUserProjectAccess,
} from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendBadRequest,
  sendConflict,
} from "@/common/utils/response.util.js";

const timelineTags = ["Projects", "Timeline"];

async function verifyTaskAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  taskId: string,
  tenantId: string,
) {
  const taskResult = await TimelineService.getTaskById(taskId, tenantId);
  if ("error" in taskResult) {
    sendNotFound(reply, "Task");
    return null;
  }

  const hasAccess = await verifyUserProjectAccess(
    request,
    reply,
    taskResult.data.projectId,
  );
  if (!hasAccess) {
    return null;
  }

  return taskResult.data;
}

export const timelineRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: timelineTags,
        summary: "Get Project Timeline Data",
        params: projectIdParamSchema,
        querystring: timelineQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = timelineQuerySchema.parse(request.query ?? {});

      const result = await TimelineService.getTimelineData(
        projectId,
        tenantId,
        query,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(reply, result.data.meta);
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
      schema: {
        tags: timelineTags,
        summary: "Update Task Timeline Dates",
        params: taskIdParamSchema,
        body: updateTaskDatesSchema,
      },
    },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTaskDatesSchema.parse(request.body);

      const existing = await verifyTaskAccess(request, reply, taskId, tenantId);
      if (!existing) {
        return;
      }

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
      schema: {
        tags: timelineTags,
        summary: "Update Task Dependencies",
        params: taskIdParamSchema,
        body: updateTaskDependenciesSchema,
      },
    },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTaskDependenciesSchema.parse(request.body);

      const existing = await verifyTaskAccess(request, reply, taskId, tenantId);
      if (!existing) {
        return;
      }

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
        return sendConflict(
          reply,
          "INVALID_DEPENDENCIES",
          "Some dependency IDs are invalid or belong to another project",
        );
      }

      if (result.error === "CIRCULAR_DEPENDENCY") {
        return sendConflict(
          reply,
          "CIRCULAR_DEPENDENCY",
          result.message || "Dependency assignment creates a cycle",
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
      schema: {
        tags: timelineTags,
        summary: "Update Task Progress",
        params: taskIdParamSchema,
        body: updateTaskProgressSchema,
      },
    },
    async (request, reply) => {
      const { taskId } = taskIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTaskProgressSchema.parse(request.body);

      const existing = await verifyTaskAccess(request, reply, taskId, tenantId);
      if (!existing) {
        return;
      }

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
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: timelineTags,
        summary: "Get Project Critical Path",
        params: projectIdParamSchema,
        querystring: criticalPathQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = criticalPathQuerySchema.parse(request.query ?? {});

      const result = await TimelineService.getCriticalPath(
        projectId,
        tenantId,
        query,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/overdue",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: timelineTags,
        summary: "Get Project Overdue Tasks",
        params: projectIdParamSchema,
      },
    },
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
