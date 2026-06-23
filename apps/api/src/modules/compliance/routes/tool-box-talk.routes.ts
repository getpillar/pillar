import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as ToolBoxTalkService from "../services/tool-box-talk.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const topicEnum = z.enum([
  "fall_protection",
  "scaffolding",
  "trenching",
  "electrical_safety",
  "ppe",
  "heat_illness",
  "cold_stress",
  "crane_safety",
  "confined_space",
  "fire_prevention",
  "housekeeping",
  "ladder_safety",
  "hand_tool_safety",
  "power_tool_safety",
  "hazard_communication",
  "lockout_tagout",
  "silica_exposure",
  "noise_exposure",
  "back_injury_prevention",
  "struck_by_hazards",
  "caught_in_between",
  "custom",
]);

const createTalkSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1),
  topic: topicEnum,
  content: z.string().min(1),
  durationMins: z.number().int().min(1).max(120).optional(),
  scheduledDate: z.string(),
  scheduledTime: z.string().optional(),
  location: z.string().optional(),
  conductedBy: z.string().uuid().optional(),
  conductorName: z.string().optional(),
  notes: z.string().optional(),
});

const updateTalkSchema = createTalkSchema.partial().omit({ projectId: true });

const addAttendeeSchema = z.object({
  workerId: z.string().uuid().optional(),
  attendeeName: z.string().min(1),
  company: z.string().optional(),
  trade: z.string().optional(),
  signatureData: z.string().optional(),
  acknowledged: z.boolean().optional(),
});

const bulkAttendeeSchema = z.object({
  attendees: z.array(addAttendeeSchema).min(1).max(200),
});

export const toolBoxTalkRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/templates", async (_request, reply) => {
    const result = await ToolBoxTalkService.getTemplates();
    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const query = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolBoxTalkService.getProjectTalks(
      projectId,
      tenantId,
      query,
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

    const result = await ToolBoxTalkService.getTalkById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createTalkSchema.parse(request.body);

    const result = await ToolBoxTalkService.createTalk({
      ...body,
      tenantId,
      userId: request.userId!,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/from-template/:templateTopic", async (request, reply) => {
    const tenantId = request.tenantId;
    const { templateTopic } = request.params as { templateTopic: string };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const { projectId, scheduledDate, scheduledTime, location } =
      request.body as {
        projectId: string;
        scheduledDate: string;
        scheduledTime?: string;
        location?: string;
      };

    if (!projectId || !scheduledDate) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "MISSING_FIELDS",
          message: "projectId and scheduledDate are required",
        },
      });
    }

    const result = await ToolBoxTalkService.createTalkFromTemplate({
      tenantId,
      userId: request.userId!,
      templateTopic,
      projectId,
      scheduledDate,
      scheduledTime,
      location,
    });

    if (result.error === "TEMPLATE_NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Template not found" },
      });
    }

    if (result.error === "PROJECT_NOT_FOUND") {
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
    const body = updateTalkSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolBoxTalkService.updateTalk(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/start", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolBoxTalkService.startTalk(id, tenantId);

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Talk not found or not in scheduled status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/complete", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolBoxTalkService.completeTalk(
      id,
      tenantId,
      request.userId!,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Talk not found or already completed/cancelled",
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

    const result = await ToolBoxTalkService.deleteTalk(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/attendees", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = addAttendeeSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolBoxTalkService.addAttendee(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    if (result.error === "DUPLICATE") {
      return reply.status(409).send({
        success: false,
        error: {
          code: "DUPLICATE",
          message: "Attendee already signed in",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/attendees/bulk", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { attendees } = bulkAttendeeSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolBoxTalkService.bulkAddAttendees(
      id,
      tenantId,
      attendees,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id/attendees/:attendeeId",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const { attendeeId } = z
      .object({ attendeeId: z.string().uuid() })
      .parse(request.params);

    const result = await ToolBoxTalkService.removeAttendee(id, attendeeId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Attendee not found" },
      });
    }

    return reply.status(204).send();
  });
};
