import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as CustomerService from "@/modules/portals/services/customer.service.js";
import * as TicketService from "@/modules/portals/services/ticket.service.js";
import { requireCustomer } from "@/common/middleware/customer-auth.guard.js";
import {
  CreateCustomerTicketSchema,
  ReplyCustomerTicketSchema,
  CreateWarrantyClaimSchema,
} from "@pillar/shared";
import { sendSuccess, sendNotFound } from "@/common/utils/response.util.js";
import { requireTenantId } from "@/plugins/tenant.plugin.js";

export const customerPortalRoutes: FastifyPluginAsync = async (fastify) => {
  // Add the customer auth guard to all routes in this plugin
  fastify.addHook("preHandler", requireCustomer);

  fastify.get("/dashboard", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const customerId = request.customerId!;
    const result = await CustomerService.getDashboardData(tenantId, customerId);
    if (result.error === "NOT_FOUND") return sendNotFound(reply, "Customer");
    return sendSuccess(reply, result.data);
  });

  fastify.get("/tickets", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const customerId = request.customerId!;
    const result = await TicketService.getCustomerTickets(tenantId, customerId);
    return sendSuccess(reply, result.data);
  });

  fastify.post("/tickets", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const customerId = request.customerId!;
    const body = CreateCustomerTicketSchema.parse(request.body);
    const result = await TicketService.createTicket(tenantId, customerId, body);
    return sendSuccess(reply, result.data);
  });

  fastify.post("/tickets/:id/reply", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const customerId = request.customerId!;
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = ReplyCustomerTicketSchema.parse(request.body);
    const result = await TicketService.replyToTicket(
      tenantId,
      customerId,
      id,
      body,
    );
    if (result.error === "NOT_FOUND") return sendNotFound(reply, "Ticket");
    return sendSuccess(reply, result.data);
  });

  fastify.get("/warranty-claims", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const customerId = request.customerId!;
    const result = await TicketService.getCustomerWarrantyClaims(
      tenantId,
      customerId,
    );
    return sendSuccess(reply, result.data);
  });

  fastify.post("/warranty-claims", async (request, reply) => {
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
      return reply.status(403).send({
        success: false,
        error: { code: "FORBIDDEN", message: result.message },
      });
    return sendSuccess(reply, result.data);
  });
};
