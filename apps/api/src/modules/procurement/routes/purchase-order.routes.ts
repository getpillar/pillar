import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import {
  Role,
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  createPurchaseOrderItemSchema,
  updatePurchaseOrderItemSchema,
} from "@pillar/shared";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  changePurchaseOrderStatusSchema,
  createPoVendorInvoiceBodySchema,
  createVendorInvoiceBodySchema,
  discrepancyListQuerySchema,
  poInvoiceParamSchema,
  poItemParamSchema,
  purchaseOrderListQuerySchema,
  receivePurchaseOrderItemsSchema,
  resolveDiscrepancyBodySchema,
  vendorInvoiceListQuerySchema,
  vendorPoInvoiceListQuerySchema,
} from "@/modules/procurement/schemas/procurement.schema.js";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service.js";
import {
  sendProcurementServiceError,
  setPaginationHeaders,
} from "@/modules/procurement/services/procurement.util.js";
import {
  requireProjectAccess,
  requireRoles,
  verifyUserProjectAccess,
} from "@/plugins/rbac.plugin.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

const poTags = ["Procurement", "Purchase Orders"];
const threeWayMatchTags = ["Procurement", "Three-Way Matching"];

async function verifyPurchaseOrderAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  id: string,
  tenantId: string,
) {
  const poResult = await PurchaseOrderService.getPurchaseOrderById(
    id,
    tenantId,
  );
  if ("error" in poResult && poResult.error === "NOT_FOUND") {
    sendNotFound(reply, "Purchase Order");
    return null;
  }

  const purchaseOrder = "data" in poResult ? poResult.data : undefined;
  if (!purchaseOrder) {
    sendNotFound(reply, "Purchase Order");
    return null;
  }

  if (purchaseOrder.projectId) {
    const hasAccess = await verifyUserProjectAccess(
      request,
      reply,
      purchaseOrder.projectId,
    );
    if (!hasAccess) {
      return null;
    }
  }

  return purchaseOrder;
}

export const purchaseOrderRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List purchase orders for a project
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: poTags,
        summary: "List Purchase Orders for a Project",
        params: projectIdParamSchema,
        querystring: purchaseOrderListQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = purchaseOrderListQuerySchema.parse(request.query ?? {});
      const tenantId = requireTenantId(request);

      const result = await PurchaseOrderService.getPurchaseOrders(
        projectId,
        tenantId,
        query,
      );

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );

  // 2. Get purchase order by ID
  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: poTags,
        summary: "Get Purchase Order by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const purchaseOrder = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!purchaseOrder) {
        return;
      }

      return sendSuccess(reply, purchaseOrder);
    },
  );

  // 3. Create purchase order
  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: poTags,
        summary: "Create Purchase Order",
        body: createPurchaseOrderSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createPurchaseOrderSchema.parse(request.body);

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        body.projectId,
      );
      if (!hasAccess) {
        return;
      }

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

  // 4. Update purchase order
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: poTags,
        summary: "Update Purchase Order",
        params: idParamSchema,
        body: updatePurchaseOrderSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updatePurchaseOrderSchema.parse(request.body);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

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

  // 5. Delete purchase order
  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: poTags,
        summary: "Delete Purchase Order",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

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

  // 6. Add line item to purchase order
  fastify.post(
    "/:id/items",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: poTags,
        summary: "Add Purchase Order Item",
        params: idParamSchema,
        body: createPurchaseOrderItemSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = createPurchaseOrderItemSchema.parse(request.body);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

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

  // 7. Update purchase order line item
  fastify.patch(
    "/:id/items/:itemId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: poTags,
        summary: "Update Purchase Order Item",
        params: poItemParamSchema,
        body: updatePurchaseOrderItemSchema,
      },
    },
    async (request, reply) => {
      const { id, itemId } = poItemParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updatePurchaseOrderItemSchema.parse(request.body);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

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

  // 8. Delete purchase order line item
  fastify.delete(
    "/:id/items/:itemId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: poTags,
        summary: "Delete Purchase Order Item",
        params: poItemParamSchema,
      },
    },
    async (request, reply) => {
      const { id, itemId } = poItemParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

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

  // 9. Transition purchase order status
  fastify.post(
    "/:id/status",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: poTags,
        summary: "Change Purchase Order Status",
        params: idParamSchema,
        body: changePurchaseOrderStatusSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = changePurchaseOrderStatusSchema.parse(request.body);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

      const result = await PurchaseOrderService.changePurchaseOrderStatus(
        id,
        tenantId,
        userId,
        body,
        request.userRole,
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

  // 10. Receive purchase order items
  fastify.post(
    "/:id/receive",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: poTags,
        summary: "Receive Purchase Order Items",
        params: idParamSchema,
        body: receivePurchaseOrderItemsSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = receivePurchaseOrderItemsSchema.parse(request.body);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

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

  // 11. List vendor invoices for a purchase order
  fastify.get(
    "/:id/invoices",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: threeWayMatchTags,
        summary: "Get Vendor Invoices for a Purchase Order",
        params: idParamSchema,
        querystring: vendorPoInvoiceListQuerySchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const parsedQuery = vendorPoInvoiceListQuerySchema.parse(
        request.query ?? {},
      );
      const tenantId = requireTenantId(request);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

      const serviceQuery = {
        ...(parsedQuery.matchStatus !== undefined
          ? { matchStatus: parsedQuery.matchStatus }
          : {}),
        ...(parsedQuery.page !== undefined ? { page: parsedQuery.page } : {}),
        ...(parsedQuery.limit !== undefined
          ? { limit: parsedQuery.limit }
          : {}),
      };

      const result =
        Object.keys(serviceQuery).length > 0
          ? await ThreeWayMatchService.getVendorInvoicesByPO(
              id,
              tenantId,
              serviceQuery,
            )
          : await ThreeWayMatchService.getVendorInvoicesByPO(id, tenantId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Purchase Order");
      }

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );

  // 12. Create vendor invoice linked to purchase order
  fastify.post(
    "/:id/invoices",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: threeWayMatchTags,
        summary: "Create Vendor Invoice for Purchase Order",
        params: idParamSchema,
        body: createPoVendorInvoiceBodySchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const data = createPoVendorInvoiceBodySchema.parse(request.body);

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        data.projectId,
      );
      if (!hasAccess) {
        return;
      }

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

  // 13. Perform 3-way match scoped to purchase order
  fastify.post(
    "/:id/invoices/:invoiceId/match",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: threeWayMatchTags,
        summary: "Perform Three-Way Match for Purchase Order Invoice",
        params: poInvoiceParamSchema,
      },
    },
    async (request, reply) => {
      const { id, invoiceId } = poInvoiceParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const existing = await verifyPurchaseOrderAccess(
        request,
        reply,
        id,
        tenantId,
      );
      if (!existing) {
        return;
      }

      const result = await ThreeWayMatchService.performThreeWayMatch(
        invoiceId,
        tenantId,
        userId,
        id,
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

  // 14. Create vendor invoice (body purchaseOrderId)
  fastify.post(
    "/invoices",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: threeWayMatchTags,
        summary: "Create Vendor Invoice",
        body: createVendorInvoiceBodySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const data = createVendorInvoiceBodySchema.parse(request.body);

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        data.projectId,
      );
      if (!hasAccess) {
        return;
      }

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

  // 15. List vendor invoices for a project
  fastify.get(
    "/invoices/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: threeWayMatchTags,
        summary: "List Vendor Invoices for a Project",
        params: projectIdParamSchema,
        querystring: vendorInvoiceListQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const parsedQuery = vendorInvoiceListQuerySchema.parse(
        request.query ?? {},
      );
      const tenantId = requireTenantId(request);

      const serviceQuery = {
        ...(parsedQuery.purchaseOrderId !== undefined
          ? { purchaseOrderId: parsedQuery.purchaseOrderId }
          : {}),
        ...(parsedQuery.matchStatus !== undefined
          ? { matchStatus: parsedQuery.matchStatus }
          : {}),
        ...(parsedQuery.page !== undefined ? { page: parsedQuery.page } : {}),
        ...(parsedQuery.limit !== undefined
          ? { limit: parsedQuery.limit }
          : {}),
      };

      const result = await ThreeWayMatchService.getVendorInvoices(
        projectId,
        tenantId,
        serviceQuery,
      );

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );

  // 16. Get vendor invoice by ID
  fastify.get(
    "/invoices/:id",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: threeWayMatchTags,
        summary: "Get Vendor Invoice by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ThreeWayMatchService.getVendorInvoiceById(
        id,
        tenantId,
      );
      if (("error" in result && result.error) || !result.data) {
        return sendNotFound(reply, "Vendor Invoice");
      }

      if (result.data.projectId) {
        const hasAccess = await verifyUserProjectAccess(
          request,
          reply,
          result.data.projectId,
        );
        if (!hasAccess) {
          return;
        }
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 17. Perform 3-way match by invoice ID
  fastify.post(
    "/invoices/:id/match",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: threeWayMatchTags,
        summary: "Perform Three-Way Match for Vendor Invoice",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const existingInvoice = await ThreeWayMatchService.getVendorInvoiceById(
        id,
        tenantId,
      );
      if (
        ("error" in existingInvoice && existingInvoice.error) ||
        !existingInvoice.data
      ) {
        return sendNotFound(reply, "Vendor Invoice");
      }

      if (existingInvoice.data.projectId) {
        const hasAccess = await verifyUserProjectAccess(
          request,
          reply,
          existingInvoice.data.projectId,
        );
        if (!hasAccess) {
          return;
        }
      }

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

  // 18. List receiving discrepancies for a project
  fastify.get(
    "/discrepancies/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: threeWayMatchTags,
        summary: "List Receiving Discrepancies for a Project",
        params: projectIdParamSchema,
        querystring: discrepancyListQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const parsedQuery = discrepancyListQuerySchema.parse(request.query ?? {});
      const tenantId = requireTenantId(request);

      const serviceQuery = {
        ...(parsedQuery.status !== undefined
          ? { status: parsedQuery.status }
          : {}),
        ...(parsedQuery.severity !== undefined
          ? { severity: parsedQuery.severity }
          : {}),
        ...(parsedQuery.discrepancyType !== undefined
          ? { discrepancyType: parsedQuery.discrepancyType }
          : {}),
        ...(parsedQuery.purchaseOrderId !== undefined
          ? { purchaseOrderId: parsedQuery.purchaseOrderId }
          : {}),
        page: parsedQuery.page,
        limit: parsedQuery.limit,
      };

      const result = await ThreeWayMatchService.getDiscrepancies(
        projectId,
        tenantId,
        serviceQuery,
      );

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );

  // 19. Resolve or waive receiving discrepancy
  fastify.post(
    "/discrepancies/:id/resolve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: threeWayMatchTags,
        summary: "Resolve or Waive Receiving Discrepancy",
        params: idParamSchema,
        body: resolveDiscrepancyBodySchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = resolveDiscrepancyBodySchema.parse(request.body);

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
