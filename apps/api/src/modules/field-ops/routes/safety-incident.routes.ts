import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as SafetyIncidentService from "@/modules/field-ops/services/safety-incident.service.js";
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

const createIncidentSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(255),
  description: z.string().min(1),
  incidentType: z.enum([
    "near_miss",
    "first_aid",
    "recordable",
    "lost_time",
    "property_damage",
    "environmental",
  ]),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  incidentDate: z.string().refine((s) => !Number.isNaN(Date.parse(s)), {
    message: "Invalid date",
  }), // ISO date
  incidentTime: z.string().max(20).optional(),
  location: z.string().max(255).optional(),
  weather: z.string().max(50).optional(),
  injuredParty: z.string().max(255).optional(),
  witnesses: z.string().optional(),
  workersOnSite: z.number().int().optional(),
  immediateAction: z.string().optional(),
  photoUrls: z.array(z.string().url()).optional(),
});

const updateIncidentSchema = createIncidentSchema
  .partial()
  .omit({ projectId: true })
  .extend({
    status: z
      .enum(["reported", "investigating", "resolved", "closed"])
      .optional(),
    rootCause: z.string().optional(),
    correctiveAction: z.string().optional(),
    preventiveAction: z.string().optional(),
    investigationNotes: z.string().optional(),
    closureNotes: z.string().optional(),
    oshaRecordable: z.boolean().optional(),
    daysLost: z.number().int().optional(),
    restrictedDays: z.number().int().optional(),
    reportUrl: z.string().url().optional(),
  });

const resolveIncidentSchema = z.object({
  rootCause: z.string().min(1),
  correctiveAction: z.string().min(1),
  preventiveAction: z.string().optional(),
});

const getSafetyIncidentsQuerySchema = z.object({
  status: z
    .enum(["reported", "investigating", "resolved", "closed"])
    .optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  type: z
    .enum([
      "near_miss",
      "first_aid",
      "recordable",
      "lost_time",
      "property_damage",
      "environmental",
    ])
    .optional(),
});

export const safetyIncidentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Get Safety Incidents",
        querystring: getSafetyIncidentsQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = getSafetyIncidentsQuerySchema.parse(request.query || {});

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await SafetyIncidentService.getSafetyIncidents(tenantId, query)
        : await SafetyIncidentService.getSafetyIncidents(tenantId, query, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Get Safety Incidents for a Project",
        params: projectIdParamSchema,
        querystring: getSafetyIncidentsQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = getSafetyIncidentsQuerySchema.parse(request.query || {});

      const result = await SafetyIncidentService.getSafetyIncidentsByProject(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Get a Safety Incident by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SafetyIncidentService.getSafetyIncidentById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Safety incident");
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
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Create a Safety Incident",
        body: createIncidentSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createIncidentSchema.parse(request.body);

      const result = await SafetyIncidentService.createSafetyIncident({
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
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Update a Safety Incident",
        params: idParamSchema,
        body: updateIncidentSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateIncidentSchema.parse(request.body);

      const result = await SafetyIncidentService.updateSafetyIncident(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Safety incident");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/investigate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Investigate a Safety Incident",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SafetyIncidentService.investigateSafetyIncident(
        id,
        tenantId,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Incident not found or not in reported status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/resolve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Resolve a Safety Incident",
        params: idParamSchema,
        body: resolveIncidentSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = resolveIncidentSchema.parse(request.body);

      const result = await SafetyIncidentService.resolveSafetyIncident(
        id,
        tenantId,
        body,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Incident not found or not in a resolvable status",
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
        tags: ["Field Operations", "Safety Incidents"],
        summary: "Delete a Safety Incident",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SafetyIncidentService.deleteSafetyIncident(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Safety incident");
      }

      return sendNoContent(reply);
    },
  );
};
