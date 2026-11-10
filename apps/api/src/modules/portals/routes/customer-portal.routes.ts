import type { FastifyPluginAsync } from "fastify";
import * as CustomerService from "@/modules/portals/services/customer.service.js";
import * as TicketService from "@/modules/portals/services/ticket.service.js";
import { requireCustomer } from "@/common/middleware/customer-auth.guard.js";
import {
  idParamSchema,
  customerDashboardRouteSchema,
  customerTicketsQueryRouteSchema,
  customerTicketDetailRouteSchema,
  createCustomerTicketRouteSchema,
  replyCustomerTicketRouteSchema,
  closeCustomerTicketRouteSchema,
  customerWarrantyClaimsQueryRouteSchema,
  customerWarrantyClaimDetailRouteSchema,
  createCustomerWarrantyClaimRouteSchema,
} from "@/modules/portals/schemas/customer-portal.schema.js";
import {
  CustomerTicketQuerySchema,
  CreateCustomerTicketSchema,
  ReplyCustomerTicketSchema,
  CloseCustomerTicketSchema,
  CustomerWarrantyClaimQuerySchema,
  CreateWarrantyClaimSchema,
} from "@pillar/shared";
import {
  sendSuccess,
  sendNotFound,
  sendForbidden,
} from "@/common/utils/response.util.js";
import { requireTenantId } from "@/plugins/tenant.plugin.js";

export const customerPortalRoutes: FastifyPluginAsync = async (fastify) => {
  // Add the customer auth guard to all routes in this plugin
  fastify.addHook("preHandler", requireCustomer);

  // 1. Dashboard summary
  fastify.get(
    "/dashboard",
    { schema: customerDashboardRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const result = await CustomerService.getDashboardData(
        tenantId,
        customerId,
      );
      if (result.error === "NOT_FOUND") return sendNotFound(reply, "Customer");
      return sendSuccess(reply, result.data);
    },
  );

  // 2. List customer tickets (paginated)
  fastify.get(
    "/tickets",
    { schema: customerTicketsQueryRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const query = CustomerTicketQuerySchema.parse(request.query ?? {});

      const result = await TicketService.getCustomerTickets(
        tenantId,
        customerId,
        query,
      );

      reply.header("X-Total-Count", String(result.pagination.total));
      reply.header("X-Page", String(result.pagination.page));
      reply.header("X-Limit", String(result.pagination.limit));
      reply.header("X-Total-Pages", String(result.pagination.totalPages));

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  // 3. Create customer ticket
  fastify.post(
    "/tickets",
    { schema: createCustomerTicketRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const body = CreateCustomerTicketSchema.parse(request.body);
      const result = await TicketService.createTicket(
        tenantId,
        customerId,
        body,
      );
      return sendSuccess(reply, result.data);
    },
  );

  // 4. Get single customer ticket with full message history
  fastify.get(
    "/tickets/:id",
    { schema: customerTicketDetailRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const { id } = idParamSchema.parse(request.params);

      const result = await TicketService.getTicketById(
        tenantId,
        customerId,
        id,
      );
      if (result.error === "NOT_FOUND") return sendNotFound(reply, "Ticket");

      return sendSuccess(reply, result.data);
    },
  );

  // 5. Reply to customer ticket
  fastify.post(
    "/tickets/:id/reply",
    { schema: replyCustomerTicketRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const { id } = idParamSchema.parse(request.params);
      const body = ReplyCustomerTicketSchema.parse(request.body);

      const result = await TicketService.replyToTicket(
        tenantId,
        customerId,
        id,
        body,
      );
      if (result.error === "NOT_FOUND") return sendNotFound(reply, "Ticket");

      return sendSuccess(reply, result.data);
    },
  );

  // 6. Close customer ticket
  fastify.patch(
    "/tickets/:id/close",
    { schema: closeCustomerTicketRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const { id } = idParamSchema.parse(request.params);
      const body = CloseCustomerTicketSchema.parse(request.body ?? {});

      const result = await TicketService.closeTicket(
        tenantId,
        customerId,
        id,
        body,
      );
      if (result.error === "NOT_FOUND") return sendNotFound(reply, "Ticket");

      return sendSuccess(reply, result.data);
    },
  );

  // 7. List customer warranty claims (paginated)
  fastify.get(
    "/warranty-claims",
    { schema: customerWarrantyClaimsQueryRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const query = CustomerWarrantyClaimQuerySchema.parse(request.query ?? {});

      const result = await TicketService.getCustomerWarrantyClaims(
        tenantId,
        customerId,
        query,
      );

      reply.header("X-Total-Count", String(result.pagination.total));
      reply.header("X-Page", String(result.pagination.page));
      reply.header("X-Limit", String(result.pagination.limit));
      reply.header("X-Total-Pages", String(result.pagination.totalPages));

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  // 8. Get single customer warranty claim by ID
  fastify.get(
    "/warranty-claims/:id",
    { schema: customerWarrantyClaimDetailRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const { id } = idParamSchema.parse(request.params);

      const result = await TicketService.getWarrantyClaimById(
        tenantId,
        customerId,
        id,
      );
      if (result.error === "NOT_FOUND")
        return sendNotFound(reply, "Warranty claim");

      return sendSuccess(reply, result.data);
    },
  );

  // 9. Create customer warranty claim
  fastify.post(
    "/warranty-claims",
    { schema: createCustomerWarrantyClaimRouteSchema },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const customerId = request.customerId!;
      const body = CreateWarrantyClaimSchema.parse(request.body);

      const result = await TicketService.createWarrantyClaim(
        tenantId,
        customerId,
        body,
      );
      if (result.error === "NOT_FOUND") return sendNotFound(reply, "Customer");
      if (result.error === "FORBIDDEN")
        return sendForbidden(reply, "FORBIDDEN", result.message);

      return sendSuccess(reply, result.data);
    },
  );
};
