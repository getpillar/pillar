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
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
} from "@/common/utils/response.util.js";
import { CrmService } from "@/modules/crm/services/crm.service.js";
import {
  Role,
  CreateLeadSchema,
  UpdateLeadSchema,
  CreateBookingSchema,
  CreateLeadActivitySchema,
  CreateSiteVisitSchema,
  SiteVisitFilterQuerySchema,
  LeadFilterQuerySchema,
  BookingFilterQuerySchema,
} from "@pillar/shared";

const leadIdQuerySchema = z.object({
  activityPage: z.coerce.number().int().min(1).optional(),
  activityLimit: z.coerce.number().int().min(1).max(100).optional(),
});

const leadActivitiesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const leadActivityParamSchema = z.object({
  id: z.string().uuid("Invalid lead ID"),
  activityId: z.string().uuid("Invalid activity ID"),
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
      return sendSuccess(reply, leads.data);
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

      const result = await crmService.getLeadById(tenantId, id, query);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }
      return sendSuccess(reply, result.data);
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

      const result = await crmService.getLeadActivities(tenantId, id, query);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }
      return sendSuccess(reply, result.data);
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
      const result = await crmService.createLead(tenantId, body);

      if ("error" in result && result.error === "PROJECT_NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          leadId: result.data?.id,
          projectId: body.projectId,
        },
        "[CRM] Lead created",
      );

      return sendCreated(reply, result.data);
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
      const result = await crmService.updateLead(tenantId, id, body);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          leadId: id,
        },
        "[CRM] Lead updated",
      );

      return sendSuccess(reply, result.data);
    },
  );

  // DELETE /crm/leads/:id (CRM-2)
  fastify.delete(
    "/leads/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: ["CRM"],
        summary: "Soft delete a lead",
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);
      const result = await crmService.deleteLead(tenantId, id);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          leadId: id,
        },
        "[CRM] Lead deleted",
      );

      return sendSuccess(reply, result.data);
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
      const result = await crmService.createLeadActivity(
        tenantId,
        id,
        userId,
        body,
      );
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }

      request.log.info(
        {
          tenantId,
          userId,
          leadId: id,
          activityId: result.data?.id,
          type: body.type,
        },
        "[CRM] Lead activity created",
      );

      return sendCreated(reply, result.data);
    },
  );

  // DELETE /crm/leads/:id/activities/:activityId (CRM-4)
  fastify.delete(
    "/leads/:id/activities/:activityId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: ["CRM"],
        summary: "Delete an activity from a lead",
        params: leadActivityParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id, activityId } = leadActivityParamSchema.parse(request.params);
      const result = await crmService.deleteLeadActivity(
        tenantId,
        id,
        activityId,
      );

      if (result.error === "LEAD_NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Activity");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          leadId: id,
          activityId,
        },
        "[CRM] Lead activity deleted",
      );

      return sendSuccess(reply, result.data);
    },
  );

  // GET /crm/leads/:id/site-visits
  fastify.get(
    "/leads/:id/site-visits",
    {
      schema: {
        tags: ["CRM"],
        summary: "Get site visits for a lead",
        params: idParamSchema,
        querystring: SiteVisitFilterQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);
      const query = SiteVisitFilterQuerySchema.parse(request.query || {});

      const result = await crmService.getLeadSiteVisits(tenantId, id, query);
      if (result.error === "LEAD_NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }
      return sendSuccess(reply, result.data);
    },
  );

  // POST /crm/leads/:id/site-visits
  fastify.post(
    "/leads/:id/site-visits",
    {
      schema: {
        tags: ["CRM"],
        summary: "Schedule a site visit for a lead",
        params: idParamSchema,
        body: CreateSiteVisitSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);
      const body = CreateSiteVisitSchema.parse(request.body);

      if (body.leadId && body.leadId !== id) {
        return sendBadRequest(
          reply,
          "INVALID_LEAD_ID",
          "leadId in payload must match URL parameter",
        );
      }

      const result = await crmService.createSiteVisit(tenantId, id, body);
      if (result.error === "LEAD_NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }
      if (result.error === "USER_NOT_FOUND") {
        return sendNotFound(reply, "Assigned user");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          leadId: id,
          siteVisitId: result.data?.id,
          assignedToId: body.assignedToId,
          scheduledAt: body.scheduledAt,
        },
        "[CRM] Site visit scheduled",
      );

      return sendCreated(reply, result.data);
    },
  );

  // GET /crm/bookings (CRM-3)
  fastify.get(
    "/bookings",
    {
      schema: {
        tags: ["CRM"],
        summary: "List bookings with pagination and filters",
        querystring: BookingFilterQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const filters = BookingFilterQuerySchema.parse(request.query);
      const result = await crmService.getBookings(tenantId, filters);
      return sendSuccess(reply, result.data);
    },
  );

  // GET /crm/bookings/:id (CRM-3)
  fastify.get(
    "/bookings/:id",
    {
      schema: {
        tags: ["CRM"],
        summary: "Get booking by ID with details",
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);
      const result = await crmService.getBookingById(tenantId, id);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Booking");
      }
      return sendSuccess(reply, result.data);
    },
  );

  // POST /crm/bookings
  fastify.post(
    "/bookings",
    {
      preHandler: [fastify.requireIdempotency],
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
      const result = await crmService.createBooking(tenantId, body);

      if (result.error === "LEAD_NOT_FOUND") {
        return sendNotFound(reply, "Lead");
      }
      if (result.error === "UNIT_NOT_FOUND") {
        return sendNotFound(reply, "Unit");
      }
      if (result.error === "UNIT_NOT_AVAILABLE") {
        return sendBadRequest(
          reply,
          "UNIT_NOT_AVAILABLE",
          result.message || "Unit is not available for booking",
        );
      }
      if (result.error === "CONFLICT") {
        return sendConflict(
          reply,
          "CONFLICT",
          "Unit is no longer available for booking",
        );
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          bookingId: result.data?.id,
          leadId: body.leadId,
          unitId: body.unitId,
        },
        "[CRM] Booking created",
      );

      return sendCreated(reply, result.data);
    },
  );
};
