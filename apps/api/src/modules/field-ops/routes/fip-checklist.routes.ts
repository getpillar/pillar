import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  CreateFipChecklistSchema,
  UpdateFipChecklistSchema,
  UpdateFipChecklistItemSchema,
} from "@pillar/shared";
import * as FipChecklistService from "../services/fip-checklist.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const getFipChecklistsQuerySchema = z.object({
  status: z.string().optional(),
  trade: z.string().optional(),
});

export const fipChecklistRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = (request.user as { tenantId: string }).tenantId;
    const queryResult = getFipChecklistsQuerySchema.safeParse(request.query);

    if (!queryResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query parameters",
          details: queryResult.error.errors,
        },
      });
    }

    const result = await FipChecklistService.getFipChecklists(
      projectId,
      tenantId,
      queryResult.data,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId/summary", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = (request.user as { tenantId: string }).tenantId;

    const result = await FipChecklistService.getFipChecklistSummary(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = (request.user as { tenantId: string }).tenantId;

    const result = await FipChecklistService.getFipChecklistById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    try {
      const body = CreateFipChecklistSchema.parse(request.body);
      const tenantId = (request.user as { tenantId: string }).tenantId;
      const userId = (request.user as { id: string }).id;

      const result = await FipChecklistService.createFipChecklist({
        ...body,
        tenantId,
        userId,
      });

      return reply.status(201).send({ success: true, data: result.data });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: error.errors,
          },
        });
      }
      throw error;
    }
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = (request.user as { tenantId: string }).tenantId;

    try {
      const body = UpdateFipChecklistSchema.parse(request.body);

      const result = await FipChecklistService.updateFipChecklist(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
        });
      }

      return reply.send({ success: true, data: result.data });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: error.errors,
          },
        });
      }
      throw error;
    }
  });

  fastify.patch("/:id/items/:itemId", async (request, reply) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const tenantId = (request.user as { tenantId: string }).tenantId;

    try {
      const body = UpdateFipChecklistItemSchema.parse(request.body);

      const result = await FipChecklistService.updateFipChecklistItem(
        id,
        itemId,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
        });
      }

      if (result.error === "ITEM_NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "FIP Checklist Item not found" },
        });
      }

      return reply.send({ success: true, data: result.data });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: error.errors,
          },
        });
      }
      throw error;
    }
  });

  fastify.post("/:id/complete", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = (request.user as { tenantId: string }).tenantId;
    const userId = (request.user as { id: string }).id;

    const result = await FipChecklistService.completeFipChecklist(
      id,
      tenantId,
      userId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
      });
    }

    if (result.error === "VALIDATION_ERROR") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Cannot complete checklist with pending items",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = (request.user as { tenantId: string }).tenantId;

      const result = await FipChecklistService.deleteFipChecklist(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
        });
      }

      return reply.send({ success: true });
    },
  );
};
