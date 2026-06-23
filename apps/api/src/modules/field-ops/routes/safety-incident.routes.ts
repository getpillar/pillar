import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as SafetyIncidentService from "../services/safety-incident.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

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
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const queryResult = getSafetyIncidentsQuerySchema.safeParse(request.query);
    if (!queryResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query parameters",
        },
      });
    }

    const result = await SafetyIncidentService.getSafetyIncidents(
      tenantId,
      queryResult.data,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const queryResult = getSafetyIncidentsQuerySchema.safeParse(request.query);
    if (!queryResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query parameters",
        },
      });
    }

    const result = await SafetyIncidentService.getSafetyIncidentsByProject(
      projectId,
      tenantId,
      queryResult.data,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SafetyIncidentService.getSafetyIncidentById(
      id,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Safety incident not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createIncidentSchema.parse(request.body);

    const result = await SafetyIncidentService.createSafetyIncident({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateIncidentSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SafetyIncidentService.updateSafetyIncident(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Safety incident not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/investigate", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SafetyIncidentService.investigateSafetyIncident(
      id,
      tenantId,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Incident not found or not in reported status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/resolve", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = resolveIncidentSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SafetyIncidentService.resolveSafetyIncident(
      id,
      tenantId,
      body,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Incident not found or not in a resolvable status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SafetyIncidentService.deleteSafetyIncident(
      id,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Safety incident not found" },
      });
    }

    return reply.status(204).send();
  });
};
