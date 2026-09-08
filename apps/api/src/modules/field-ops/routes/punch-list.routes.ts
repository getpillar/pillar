import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as PunchListService from "@/modules/field-ops/services/punch-list.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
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

const createPunchListSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  category: z
    .enum([
      "general",
      "electrical",
      "plumbing",
      "hvac",
      "structural",
      "finish",
      "landscape",
      "other",
    ])
    .optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  location: z.string().max(255).optional(),
  floor: z.string().max(50).optional(),
  room: z.string().max(100).optional(),
  drawingRef: z.string().max(255).optional(),
  assignedToId: z.string().uuid().optional(),
  dueDate: z
    .string()
    .optional()
    .refine((v) => v === undefined || !Number.isNaN(Date.parse(v)), {
      message: "Invalid date string",
    }),
  notes: z.string().optional(),
  photoUrls: z.array(z.string().url()).optional(),
});

const updatePunchListSchema = createPunchListSchema
  .partial()
  .omit({ projectId: true })
  .extend({
    status: z
      .enum(["open", "in_progress", "resolved", "verified", "wont_fix"])
      .optional(),
  });

const resolveSchema = z.object({
  resolution: z.string().min(1),
});

const getPunchListQuerySchema = z.object({
  status: z
    .enum(["open", "in_progress", "resolved", "verified", "wont_fix"])
    .optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
});

export const punchListRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const queryResult = getPunchListQuerySchema.safeParse(request.query);
      if (!queryResult.success) {
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          "Invalid query parameters",
        );
      }

      const result = await PunchListService.getPunchListItems(
        projectId,
        tenantId,
        queryResult.data,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PunchListService.getPunchListItemById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Punch list item");
      }

      return sendSuccess(reply, result.data);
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

      const body = createPunchListSchema.parse(request.body);

      const result = await PunchListService.createPunchListItem({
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
      const body = updatePunchListSchema.parse(request.body);

      const result = await PunchListService.updatePunchListItem(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Punch list item");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/resolve",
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
      const body = resolveSchema.parse(request.body);

      const result = await PunchListService.resolvePunchListItem(
        id,
        tenantId,
        body.resolution,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Item not found or not in a resolvable status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/verify",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await PunchListService.verifyPunchListItem(
        id,
        tenantId,
        userId,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Item not found or not in resolved status",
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

      const result = await PunchListService.deletePunchListItem(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Punch list item");
      }

      return sendNoContent(reply);
    },
  );
};
