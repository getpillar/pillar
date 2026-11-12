import { Role } from "@pillar/shared";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  createActionItemSchema,
  createMeetingSchema,
  meetingActionParamSchema,
  meetingListQuerySchema,
  updateActionItemSchema,
  updateMeetingSchema,
} from "@/modules/projects/schemas/project.schema.js";
import * as MeetingMinutesService from "@/modules/projects/services/meeting-minutes.service.js";
import { setPaginationHeaders } from "@/modules/projects/services/projects.util.js";
import {
  requireProjectAccess,
  requireRoles,
  verifyUserProjectAccess,
} from "@/plugins/rbac.plugin.js";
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

const meetingTags = ["Projects", "Meeting Minutes"];

async function verifyMeetingAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  id: string,
  tenantId: string,
) {
  const result = await MeetingMinutesService.getMeetingById(id, tenantId);
  if ("error" in result && result.error === "NOT_FOUND") {
    sendNotFound(reply, "Meeting");
    return null;
  }

  const meeting = "data" in result ? result.data : undefined;
  if (!meeting) {
    sendNotFound(reply, "Meeting");
    return null;
  }

  const hasAccess = await verifyUserProjectAccess(
    request,
    reply,
    meeting.projectId,
  );
  if (!hasAccess) {
    return null;
  }

  return meeting;
}

export const meetingMinutesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: meetingTags,
        summary: "List Project Meetings",
        params: projectIdParamSchema,
        querystring: meetingListQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = meetingListQuerySchema.parse(request.query ?? {});

      const result = await MeetingMinutesService.getMeetings(
        projectId,
        tenantId,
        query,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(reply, result.data.meta);
      return reply.status(200).send({
        success: true as const,
        data: result.data.items,
        pagination: result.data.meta,
        meta: result.data.meta,
      });
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: meetingTags,
        summary: "Get Meeting Minutes by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const meeting = await verifyMeetingAccess(request, reply, id, tenantId);
      if (!meeting) {
        return;
      }

      return sendSuccess(reply, meeting);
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
        tags: meetingTags,
        summary: "Create Meeting Minutes",
        body: createMeetingSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createMeetingSchema.parse(request.body);

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        body.projectId,
      );
      if (!hasAccess) {
        return;
      }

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
      schema: {
        tags: meetingTags,
        summary: "Update Meeting Minutes",
        params: idParamSchema,
        body: updateMeetingSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateMeetingSchema.parse(request.body);

      const existing = await verifyMeetingAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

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
      schema: {
        tags: meetingTags,
        summary: "Delete Meeting Minutes",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const existing = await verifyMeetingAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: meetingTags,
        summary: "Publish Meeting Minutes",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const existing = await verifyMeetingAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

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
      schema: {
        tags: meetingTags,
        summary: "Create Meeting Action Item",
        params: idParamSchema,
        body: createActionItemSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = createActionItemSchema.parse(request.body);

      const existing = await verifyMeetingAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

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
      schema: {
        tags: meetingTags,
        summary: "Update Meeting Action Item",
        params: meetingActionParamSchema,
        body: updateActionItemSchema,
      },
    },
    async (request, reply) => {
      const { id, actionId } = meetingActionParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateActionItemSchema.parse(request.body);

      const existing = await verifyMeetingAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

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
      schema: {
        tags: meetingTags,
        summary: "Delete Meeting Action Item",
        params: meetingActionParamSchema,
      },
    },
    async (request, reply) => {
      const { id, actionId } = meetingActionParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const existing = await verifyMeetingAccess(request, reply, id, tenantId);
      if (!existing) {
        return;
      }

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
