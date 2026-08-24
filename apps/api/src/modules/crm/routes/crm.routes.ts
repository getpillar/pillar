import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { sendSuccess, sendCreated } from "@/common/utils/response.util.js";
import { CrmService } from "@/modules/crm/services/crm.service.js";
import {
  Role,
  CreateLeadSchema,
  UpdateLeadSchema,
  CreateBookingSchema,
  CreateLeadActivitySchema,
} from "@pillar/shared";

export const crmRoutes: FastifyPluginAsync = async (fastify) => {
  const crmService = new CrmService(fastify.prisma);

  // Require valid user and tenant context for all CRM routes
  fastify.addHook("preHandler", requireUser);
  fastify.addHook("preHandler", requireTenant);

  // Users must be owner, admin, or manager to access CRM
  fastify.addHook(
    "preHandler",
    requireRoles([Role.Owner, Role.Admin, Role.Manager]),
  );

  fastify.get("/leads", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const filters = z
      .object({
        status: z.string().optional(),
        projectId: z.string().uuid().optional(),
      })
      .parse(request.query);
    const leads = await crmService.getLeads(tenantId, filters);
    return sendSuccess(reply, leads);
  });

  // GET /crm/leads/:id
  fastify.get("/leads/:id", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const lead = await crmService.getLeadById(tenantId, id);
    return sendSuccess(reply, lead);
  });

  // POST /crm/leads
  fastify.post("/leads", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const body = CreateLeadSchema.parse(request.body);
    const lead = await crmService.createLead(tenantId, body);
    return sendCreated(reply, lead);
  });

  // PATCH /crm/leads/:id
  fastify.patch("/leads/:id", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = UpdateLeadSchema.parse(request.body);
    const lead = await crmService.updateLead(tenantId, id, body);
    return sendSuccess(reply, lead);
  });

  // POST /crm/leads/:id/activities
  fastify.post("/leads/:id/activities", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const userId = requireUserId(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = CreateLeadActivitySchema.parse(request.body);
    const activity = await crmService.createLeadActivity(
      tenantId,
      id,
      userId,
      body,
    );
    return sendCreated(reply, activity);
  });

  // POST /crm/bookings
  fastify.post("/bookings", async (request, reply) => {
    const tenantId = requireTenantId(request);
    const body = CreateBookingSchema.parse(request.body);
    const booking = await crmService.createBooking(tenantId, body);
    return sendCreated(reply, booking);
  });
};
