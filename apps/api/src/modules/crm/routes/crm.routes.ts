import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  successResponseSchema,
} from "@/common/schemas/common.schema.js";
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
  LeadFilterQuerySchema,
} from "@pillar/shared";

const leadIdQuerySchema = z.object({
  activityPage: z.coerce.number().int().min(1).optional(),
  activityLimit: z.coerce.number().int().min(1).max(100).optional(),
});

const leadActivitiesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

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

  fastify.get(
    "/leads",
    {
      schema: {
        tags: ["CRM"],
        summary: "List leads with pagination and filters",
        querystring: LeadFilterQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const filters = LeadFilterQuerySchema.parse(request.query);
      const leads = await crmService.getLeads(tenantId, filters);
      return sendSuccess(reply, leads);
    },
  );

  // GET /crm/leads/:id
  fastify.get(
    "/leads/:id",
    {
      schema: {
        tags: ["CRM"],
        summary: "Get lead by ID with details and activities",
        params: idParamSchema,
        querystring: leadIdQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);
      const query = leadIdQuerySchema.parse(request.query || {});

      const lead = await crmService.getLeadById(tenantId, id, query);
      return sendSuccess(reply, lead);
    },
  );

  // GET /crm/leads/:id/activities
  fastify.get(
    "/leads/:id/activities",
    {
      schema: {
        tags: ["CRM"],
        summary: "Get activities for a lead",
        params: idParamSchema,
        querystring: leadActivitiesQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);
      const query = leadActivitiesQuerySchema.parse(request.query || {});

      const activities = await crmService.getLeadActivities(
        tenantId,
        id,
        query,
      );
      return sendSuccess(reply, activities);
    },
  );

  // POST /crm/leads
  fastify.post(
    "/leads",
    {
      schema: {
        tags: ["CRM"],
        summary: "Create a new lead",
        body: CreateLeadSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = CreateLeadSchema.parse(request.body);
      const lead = await crmService.createLead(tenantId, body);
      return sendCreated(reply, lead);
    },
  );

  // PATCH /crm/leads/:id
  fastify.patch(
    "/leads/:id",
    {
      schema: {
        tags: ["CRM"],
        summary: "Update lead details",
        params: idParamSchema,
        body: UpdateLeadSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);
      const body = UpdateLeadSchema.parse(request.body);
      const lead = await crmService.updateLead(tenantId, id, body);
      return sendSuccess(reply, lead);
    },
  );

  // POST /crm/leads/:id/activities
  fastify.post(
    "/leads/:id/activities",
    {
      schema: {
        tags: ["CRM"],
        summary: "Log an activity for a lead",
        params: idParamSchema,
        body: CreateLeadActivitySchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = idParamSchema.parse(request.params);
      const body = CreateLeadActivitySchema.parse(request.body);
      const activity = await crmService.createLeadActivity(
        tenantId,
        id,
        userId,
        body,
      );
      return sendCreated(reply, activity);
    },
  );

  // POST /crm/bookings
  fastify.post(
    "/bookings",
    {
      schema: {
        tags: ["CRM"],
        summary: "Create a unit booking for a lead",
        body: CreateBookingSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = CreateBookingSchema.parse(request.body);
      const booking = await crmService.createBooking(tenantId, body);
      return sendCreated(reply, booking);
    },
  );
};
