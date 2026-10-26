import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
  CreateToolCribItemSchema,
  UpdateToolCribItemSchema,
  CreateToolCheckoutSchema,
  ReturnToolCheckoutSchema,
} from "@pillar/shared";
import * as ToolCribService from "@/modules/field-ops/services/tool-crib.service.js";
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

const toolCribTags = ["Field Operations", "Tool Crib"];

export const toolCribRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: toolCribTags,
        summary: "Get Tool Crib Items for a Project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolCribService.getToolCribItems(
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
        tags: toolCribTags,
        summary: "Get Tool Crib Item by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolCribService.getToolCribItemById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool crib item");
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
        tags: toolCribTags,
        summary: "Create a Tool Crib Item",
        body: CreateToolCribItemSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateToolCribItemSchema.parse(request.body);

      const result = await ToolCribService.createToolCribItem({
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
      schema: {
        tags: toolCribTags,
        summary: "Update a Tool Crib Item",
        params: idParamSchema,
        body: UpdateToolCribItemSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateToolCribItemSchema.parse(request.body);

      const result = await ToolCribService.updateToolCribItem(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool crib item");
      }

      if (result.error === "INVALID_QUANTITY") {
        return sendBadRequest(
          reply,
          "INVALID_QUANTITY",
          `Cannot reduce quantity below ${result.checkedOut} (currently checked out)`,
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
        tags: toolCribTags,
        summary: "Delete a Tool Crib Item",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolCribService.deleteToolCribItem(id, tenantId);

      if (result.error === "ACTIVE_CHECKOUTS") {
        return sendBadRequest(
          reply,
          "ACTIVE_CHECKOUTS",
          `Cannot delete item with ${result.count} active checkout(s). Return all items first.`,
        );
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool crib item");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/checkout",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: toolCribTags,
        summary: "Checkout a Tool Crib Item",
        params: idParamSchema,
        body: CreateToolCheckoutSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateToolCheckoutSchema.parse(request.body);

      const result = await ToolCribService.checkoutToolCribItem(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool crib item");
      }

      if (result.error === "INSUFFICIENT_QUANTITY") {
        return sendBadRequest(
          reply,
          "INSUFFICIENT_QUANTITY",
          `Insufficient quantity. Available: ${result.availableQty}, Requested: ${body.quantity}`,
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/return",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: toolCribTags,
        summary: "Return a Checked Out Tool Crib Item",
        params: idParamSchema,
        body: ReturnToolCheckoutSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = ReturnToolCheckoutSchema.parse(request.body);

      const result = await ToolCribService.returnToolCribItem(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Checkout");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/history",
    {
      preHandler: [requireTenant],
      schema: {
        tags: toolCribTags,
        summary: "Get Checkout History for a Tool Crib Item",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolCribService.getToolCribItemHistory(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool crib item");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
