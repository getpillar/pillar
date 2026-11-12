import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as MeetingMinutesService from "@/modules/projects/services/meeting-minutes.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendBadRequest,
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
} from "@/common/utils/response.util.js";

const attendeeSchema = z.object({
  name: z.string(),
  company: z.string().optional(),
  role: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  isPresent: z.boolean().default(true),
});

const createMeetingSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1),
  meetingType: z.enum([
    "oac",
    "progress",
    "safety",
    "preconstruction",
    "coordination",
    "other",
  ]),
  date: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "Invalid date string",
  }),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  location: z.string().optional(),
  attendees: z.array(attendeeSchema).optional(),
  agenda: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(["draft", "published", "approved"]).default("draft"),
});

const updateMeetingSchema = createMeetingSchema
  .partial()
  .omit({ projectId: true });

const createActionItemSchema = z.object({
  description: z.string().min(1),
  assignedTo: z.string().uuid().optional(),
  assigneeName: z.string().optional(),
  dueDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "Invalid date string",
    })
    .optional(),
  status: z
    .enum(["open", "in_progress", "completed", "cancelled"])
    .default("open"),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  notes: z.string().optional(),
});

const updateActionItemSchema = createActionItemSchema.partial();

const meetingActionIdParamSchema = z.object({
  id: z.string().uuid(),
  actionId: z.string().uuid(),
});

export const meetingMinutesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await MeetingMinutesService.getMeetings(
        projectId,
        tenantId,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await MeetingMinutesService.getMeetingById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Meeting");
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
      const userId = requireUserId(request);

      const body = createMeetingSchema.parse(request.body);

      const result = await MeetingMinutesService.createMeeting({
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
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateMeetingSchema.parse(request.body);

      const result = await MeetingMinutesService.updateMeeting(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Meeting");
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

      const result = await MeetingMinutesService.deleteMeeting(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Meeting");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/publish",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await MeetingMinutesService.publishMeeting(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Meeting");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(reply, "INVALID_STATE", result.message);
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/actions",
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
      const body = createActionItemSchema.parse(request.body);

      const result = await MeetingMinutesService.createActionItem(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Meeting");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id/actions/:actionId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id, actionId } = meetingActionIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateActionItemSchema.parse(request.body);

      const result = await MeetingMinutesService.updateActionItem(
        actionId,
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Meeting or action item");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/actions/:actionId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id, actionId } = meetingActionIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await MeetingMinutesService.deleteActionItem(
        actionId,
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Meeting or action item");
      }

      return sendNoContent(reply);
    },
  );
};
