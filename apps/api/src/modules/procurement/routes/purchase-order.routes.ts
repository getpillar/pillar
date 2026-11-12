import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import {
  Role,
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  createPurchaseOrderItemSchema,
  updatePurchaseOrderItemSchema,
} from "@pillar/shared";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service.js";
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
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";

function sendProcurementServiceError(
  reply: FastifyReply,
  error: string,
  message: string | undefined,
  notFoundResource: string,
) {
  switch (error) {
    case "PO_NOT_FOUND":
      return sendNotFound(reply, "Purchase Order");
    case "ITEM_NOT_FOUND":
      return sendNotFound(reply, "Item");
    case "NOT_FOUND":
      return sendNotFound(reply, notFoundResource);
    case "CONFLICT":
      return sendConflict(reply, "CONFLICT", message ?? "Resource conflict");
    case "INVALID_STATE":
    case "BAD_REQUEST":
      return sendBadRequest(reply, error, message ?? "Invalid request");
    default:
      return sendBadRequest(reply, "BAD_REQUEST", message ?? "Invalid request");
  }
}

export const purchaseOrderRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const { status } = request.query as { status?: string };
      const tenantId = requireTenantId(request);

      const result = await PurchaseOrderService.getPurchaseOrders(
        projectId,
        tenantId,
        { status },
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

      const result = await PurchaseOrderService.getPurchaseOrderById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Purchase Order");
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createPurchaseOrderSchema.parse(request.body);

      const result = await PurchaseOrderService.createPurchaseOrder({
        ...body,
        tenantId,
        userId,
      });

      if (!("data" in result)) {
        return sendProcurementServiceError(
          reply,
          result.error,
          result.message,
          "Purchase Order",
        );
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = updatePurchaseOrderSchema.parse(request.body);

      const result = await PurchaseOrderService.updatePurchaseOrder(
        id,
        tenantId,
        body,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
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

      const result = await PurchaseOrderService.deletePurchaseOrder(
        id,
        tenantId,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/items",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = createPurchaseOrderItemSchema.parse(request.body);

      const result = await PurchaseOrderService.addPurchaseOrderItem(
        id,
        tenantId,
        body,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id/items/:itemId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id, itemId } = request.params as { id: string; itemId: string };
      const tenantId = requireTenantId(request);
      const body = updatePurchaseOrderItemSchema.parse(request.body);

      const result = await PurchaseOrderService.updatePurchaseOrderItem(
        id,
        itemId,
        tenantId,
        body,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/items/:itemId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id, itemId } = request.params as { id: string; itemId: string };
      const tenantId = requireTenantId(request);

      const result = await PurchaseOrderService.deletePurchaseOrderItem(
        id,
        itemId,
        tenantId,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/status",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const schema = z.object({
        status: z.enum([
          "draft",
          "submitted",
          "approved",
          "rejected",
          "sent",
          "partially_received",
          "received",
          "closed",
          "void",
        ]),
        notes: z.string().optional(),
      });

      const body = schema.parse(request.body);

      const result = await PurchaseOrderService.changePurchaseOrderStatus(
        id,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/receive",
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

      const schema = z.object({
        items: z.array(
          z.object({
            itemId: z.string().uuid(),
            quantityReceived: z.number().min(0),
            notes: z.string().optional(),
          }),
        ),
      });

      const body = schema.parse(request.body);

      const result = await PurchaseOrderService.receivePurchaseOrderItems(
        id,
        tenantId,
        userId,
        body.items,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 3-Way Match & Invoicing Routes
  fastify.get(
    "/:id/invoices",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await ThreeWayMatchService.getVendorInvoicesByPO(
        id,
        tenantId,
      );
      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Purchase Order");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/invoices",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const createInvoiceSchema = z.object({
        projectId: z.string().uuid(),
        vendorId: z.string().uuid().optional(),
        invoiceNumber: z.string().min(1),
        invoiceDate: z.string(),
        dueDate: z.string().optional(),
        taxAmount: z.number().optional(),
        lineItems: z.array(
          z.object({
            poItemId: z.string().uuid().optional(),
            description: z.string().min(1),
            quantityInvoiced: z.number().positive(),
            unitCostInvoiced: z.number().min(0),
          }),
        ),
      });

      const data = createInvoiceSchema.parse(request.body);
      const result = await ThreeWayMatchService.createVendorInvoice(tenantId, {
        ...data,
        purchaseOrderId: id,
      });

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/invoices/:invoiceId/match",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { invoiceId } = request.params as {
        id: string;
        invoiceId: string;
      };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ThreeWayMatchService.performThreeWayMatch(
        invoiceId,
        tenantId,
        userId,
      );

      if ("error" in result && result.error) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Vendor Invoice",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/invoices",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const createInvoiceSchema = z.object({
        projectId: z.string().uuid(),
        purchaseOrderId: z.string().uuid(),
        vendorId: z.string().uuid().optional(),
        invoiceNumber: z.string().min(1),
        invoiceDate: z.string(),
        dueDate: z.string().optional(),
        taxAmount: z.number().optional(),
        lineItems: z.array(
          z.object({
            poItemId: z.string().uuid().optional(),
            description: z.string().min(1),
            quantityInvoiced: z.number().positive(),
            unitCostInvoiced: z.number().min(0),
          }),
        ),
      });

      const data = createInvoiceSchema.parse(request.body);
      const result = await ThreeWayMatchService.createVendorInvoice(
        tenantId,
        data,
      );

      if ("error" in result && typeof result.error === "string") {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Purchase Order",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/invoices/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const { purchaseOrderId } = request.query as {
        purchaseOrderId?: string;
      };
      const tenantId = requireTenantId(request);

      const result = await ThreeWayMatchService.getVendorInvoices(
        projectId,
        tenantId,
        { purchaseOrderId },
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/invoices/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await ThreeWayMatchService.getVendorInvoiceById(
        id,
        tenantId,
      );
      if ("error" in result && result.error) {
        return sendNotFound(reply, "Vendor Invoice");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/invoices/:id/match",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ThreeWayMatchService.performThreeWayMatch(
        id,
        tenantId,
        userId,
      );

      if ("error" in result && result.error) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Vendor Invoice",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/discrepancies/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const { status } = request.query as { status?: string };
      const tenantId = requireTenantId(request);

      const result = await ThreeWayMatchService.getDiscrepancies(
        projectId,
        tenantId,
        { status },
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/discrepancies/:id/resolve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const schema = z.object({
        status: z.enum(["RESOLVED", "WAIVED"]),
        notes: z.string().optional(),
      });

      const body = schema.parse(request.body);
      const result = await ThreeWayMatchService.resolveDiscrepancy(
        id,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Discrepancy",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );
};
