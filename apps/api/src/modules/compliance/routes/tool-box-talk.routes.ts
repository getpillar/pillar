import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as ToolBoxTalkService from "@/modules/compliance/services/tool-box-talk.service.js";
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

const listToolBoxTalksQuerySchema = z.object({
  status: z
    .enum(["scheduled", "in_progress", "completed", "cancelled"])
    .optional(),
  topic: topicEnum.optional(),
});

export const toolBoxTalkRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/templates", async (_request, reply) => {
    const result = await ToolBoxTalkService.getTemplates();
    return sendSuccess(reply, result.data);
  });

  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = listToolBoxTalksQuerySchema.parse(request.query ?? {});

      const result = await ToolBoxTalkService.getProjectTalks(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolBoxTalkService.getTalkById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool-box talk");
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
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = createTalkSchema.parse(request.body);

      const result = await ToolBoxTalkService.createTalk({
        ...body,
        tenantId,
        userId: requireUserId(request),
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/from-template/:templateTopic",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { templateTopic } = request.params as { templateTopic: string };

      const { projectId, scheduledDate, scheduledTime, location } =
        request.body as {
          projectId: string;
          scheduledDate: string;
          scheduledTime?: string;
          location?: string;
        };

      if (!projectId || !scheduledDate) {
        return sendBadRequest(
          reply,
          "MISSING_FIELDS",
          "projectId and scheduledDate are required",
        );
      }

      const result = await ToolBoxTalkService.createTalkFromTemplate({
        tenantId,
        userId: requireUserId(request),
        templateTopic,
        projectId,
        scheduledDate,
        scheduledTime,
        location,
      });

      if (result.error === "TEMPLATE_NOT_FOUND") {
        return sendNotFound(reply, "Template");
      }

      if (result.error === "PROJECT_NOT_FOUND") {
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
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTalkSchema.parse(request.body);

      const result = await ToolBoxTalkService.updateTalk(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool-box talk");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/start",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolBoxTalkService.startTalk(id, tenantId);

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Talk not found or not in scheduled status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/complete",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolBoxTalkService.completeTalk(
        id,
        tenantId,
        requireUserId(request),
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Talk not found or already completed/cancelled",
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
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolBoxTalkService.deleteTalk(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool-box talk");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/attendees",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = addAttendeeSchema.parse(request.body);

      const result = await ToolBoxTalkService.addAttendee(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool-box talk");
      }

      if (result.error === "DUPLICATE") {
        return sendConflict(
          reply,
          "DUPLICATE",
          "Worker is already marked as attended",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/attendees/bulk",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { attendees } = bulkAttendeeSchema.parse(request.body);

      const result = await ToolBoxTalkService.bulkAddAttendees(
        id,
        tenantId,
        attendees,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool-box talk");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/attendees/:attendeeId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { attendeeId } = z
        .object({ attendeeId: z.string().uuid() })
        .parse(request.params);

      const result = await ToolBoxTalkService.removeAttendee(
        id,
        attendeeId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Attendee");
      }

      return sendNoContent(reply);
    },
  );
};
