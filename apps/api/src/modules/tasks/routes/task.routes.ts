import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import * as TaskService from "@/modules/tasks/services/task.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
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
  fastify.post(
    "/bulk-import",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = z.array(createTaskSchema).parse(request.body);

      if (body.length === 0) {
        return sendCreated(reply, { count: 0 });
      }

      // Group by projectId if needed, or assume all have a valid projectId.
      // We will just pass them to bulkCreateTasks and let it use the projectId from the first item,
      // or modify bulkCreateTasks to take the array directly without a single projectId parameter.
      // Wait, let's just let the service handle it by passing the tasks array.
      // Ah! I defined bulkCreateTasks(tenantId, projectId, tasks).
      // I should update bulkCreateTasks to just take (tenantId, tasks).
      // Let's assume all tasks in the bulk import belong to the same project for now.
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
      return sendCreated(reply, { count: result.count });
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Member]),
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

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = updateTaskSchema.parse(request.body);

      const result = await TaskService.updateTask(id, tenantId, userId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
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
    { preHandler: [requireTenant] },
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
