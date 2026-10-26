import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Role,
  CreateFipChecklistSchema,
  UpdateFipChecklistSchema,
  UpdateFipChecklistItemSchema,
} from "@pillar/shared";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as FipChecklistService from "@/modules/field-ops/services/fip-checklist.service.js";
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
} from "@/common/utils/response.util.js";

export const getFipChecklistsQuerySchema = z.object({
  status: z.string().optional(),
  trade: z.string().optional(),
});

export const fipItemParamSchema = z.object({
  id: z.string().uuid(),
  itemId: z.string().uuid(),
});

const fipChecklistTags = ["Field Operations", "FIP Checklists"];

export const fipChecklistRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: fipChecklistTags,
        summary: "Get FIP Checklists for a Project",
        params: projectIdParamSchema,
        querystring: getFipChecklistsQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = (request.query || {}) as z.infer<
        typeof getFipChecklistsQuerySchema
      >;

      const result = await FipChecklistService.getFipChecklists(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/summary",
    {
      preHandler: [requireTenant],
      schema: {
        tags: fipChecklistTags,
        summary: "Get FIP Checklists Summary for a Project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await FipChecklistService.getFipChecklistSummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: fipChecklistTags,
        summary: "Get FIP Checklist by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await FipChecklistService.getFipChecklistById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "FIP Checklist");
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
      schema: {
        tags: fipChecklistTags,
        summary: "Create a FIP Checklist",
        body: CreateFipChecklistSchema,
      },
    },
    async (request, reply) => {
      const body = CreateFipChecklistSchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await FipChecklistService.createFipChecklist({
        ...body,
        tenantId,
        userId,
      });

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
      schema: {
        tags: fipChecklistTags,
        summary: "Update a FIP Checklist",
        params: idParamSchema,
        body: UpdateFipChecklistSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateFipChecklistSchema.parse(request.body);

      const result = await FipChecklistService.updateFipChecklist(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "FIP Checklist");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/:id/items/:itemId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: fipChecklistTags,
        summary: "Update a FIP Checklist Item",
        params: fipItemParamSchema,
        body: UpdateFipChecklistItemSchema,
      },
    },
    async (request, reply) => {
      const { id, itemId } = fipItemParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateFipChecklistItemSchema.parse(request.body);

      const result = await FipChecklistService.updateFipChecklistItem(
        id,
        itemId,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "FIP Checklist");
      }

      if (result.error === "ITEM_NOT_FOUND") {
        return sendNotFound(reply, "FIP Checklist Item");
      }

      return sendSuccess(reply, result.data);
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
      schema: {
        tags: fipChecklistTags,
        summary: "Complete a FIP Checklist",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await FipChecklistService.completeFipChecklist(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "FIP Checklist");
      }

      if (result.error === "VALIDATION_ERROR") {
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          "Cannot complete checklist with pending items",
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
      schema: {
        tags: fipChecklistTags,
        summary: "Delete a FIP Checklist",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await FipChecklistService.deleteFipChecklist(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "FIP Checklist");
      }

      return sendSuccess(reply, null);
    },
  );
};
