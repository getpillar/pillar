import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Role,
  CreateFipChecklistSchema,
  UpdateFipChecklistSchema,
  UpdateFipChecklistItemSchema,
} from "@pillar/shared";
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

const getFipChecklistsQuerySchema = z.object({
  status: z.string().optional(),
  trade: z.string().optional(),
});

export const fipChecklistRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const queryResult = getFipChecklistsQuerySchema.safeParse(request.query);

      if (!queryResult.success) {
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          "Invalid query parameters",
        );
      }

      const result = await FipChecklistService.getFipChecklists(
        projectId,
        tenantId,
        queryResult.data,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/summary",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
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
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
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
    },
    async (request, reply) => {
      try {
        const body = CreateFipChecklistSchema.parse(request.body);
        const tenantId = requireTenantId(request);
        const userId = requireUserId(request);

        const result = await FipChecklistService.createFipChecklist({
          ...body,
          tenantId,
          userId,
        });

        return sendCreated(reply, result.data);
      } catch (error) {
        if (error instanceof z.ZodError) {
          return sendBadRequest(reply, "VALIDATION_ERROR", "Validation failed");
        }
        throw error;
      }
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
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      try {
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
      } catch (error) {
        if (error instanceof z.ZodError) {
          return sendBadRequest(reply, "VALIDATION_ERROR", "Validation failed");
        }
        throw error;
      }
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
    },
    async (request, reply) => {
      const { id, itemId } = request.params as { id: string; itemId: string };
      const tenantId = requireTenantId(request);

      try {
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
      } catch (error) {
        if (error instanceof z.ZodError) {
          return sendBadRequest(reply, "VALIDATION_ERROR", "Validation failed");
        }
        throw error;
      }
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
      const { id } = request.params as { id: string };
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
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await FipChecklistService.deleteFipChecklist(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "FIP Checklist");
      }

      return sendSuccess(reply, null);
    },
  );
};
