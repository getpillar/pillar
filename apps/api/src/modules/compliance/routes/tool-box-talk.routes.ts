import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
  successResponseSchema,
  paginatedResponseSchema,
} from "@/common/schemas/common.schema.js";
import * as ToolBoxTalkService from "@/modules/compliance/services/tool-box-talk.service.js";
import {
  createTalkSchema,
  updateTalkSchema,
  addAttendeeSchema,
  bulkAttendeeSchema,
  listToolBoxTalksQuerySchema,
  attendeeIdParamSchema,
  templateTopicParamSchema,
  createTalkFromTemplateSchema,
} from "@/modules/compliance/schemas/tool-box-talk.schema.js";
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

export const toolBoxTalkRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/templates",
    {
      schema: {
        tags: ["Toolbox Talks"],
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (_request, reply) => {
      const result = await ToolBoxTalkService.getTemplates();
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Toolbox Talks"],
        params: projectIdParamSchema,
        querystring: listToolBoxTalksQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = listToolBoxTalksQuerySchema.parse(request.query ?? {});

      const result = await ToolBoxTalkService.getProjectTalks(
        projectId,
        tenantId,
        query,
      );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Toolbox Talks"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Toolbox Talks"],
        body: createTalkSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createTalkSchema.parse(request.body);

      const result = await ToolBoxTalkService.createTalk({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      request.log.info(
        {
          tenantId,
          userId,
          talkId: result.data.id,
          projectId: body.projectId,
        },
        "[ToolBoxTalks] Toolbox talk created",
      );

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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Toolbox Talks"],
        params: templateTopicParamSchema,
        body: createTalkFromTemplateSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { templateTopic } = templateTopicParamSchema.parse(request.params);
      const { projectId, scheduledDate, scheduledTime, location } =
        createTalkFromTemplateSchema.parse(request.body);

      const result = await ToolBoxTalkService.createTalkFromTemplate({
        tenantId,
        userId,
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

      request.log.info(
        {
          tenantId,
          userId,
          talkId: result.data.id,
          templateTopic,
          projectId,
        },
        "[ToolBoxTalks] Toolbox talk created from template",
      );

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
        tags: ["Toolbox Talks"],
        params: idParamSchema,
        body: updateTalkSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateTalkSchema.parse(request.body);

      const result = await ToolBoxTalkService.updateTalk(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool-box talk");
      }

      request.log.info(
        { tenantId, talkId: id },
        "[ToolBoxTalks] Toolbox talk updated",
      );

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
      schema: {
        tags: ["Toolbox Talks"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, talkId: id },
        "[ToolBoxTalks] Toolbox talk started",
      );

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
      schema: {
        tags: ["Toolbox Talks"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ToolBoxTalkService.completeTalk(
        id,
        tenantId,
        userId,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Talk not found or already completed/cancelled",
        );
      }

      request.log.info(
        { tenantId, talkId: id, completedBy: userId },
        "[ToolBoxTalks] Toolbox talk completed",
      );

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
        tags: ["Toolbox Talks"],
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolBoxTalkService.deleteTalk(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Tool-box talk");
      }

      request.log.info(
        { tenantId, talkId: id },
        "[ToolBoxTalks] Toolbox talk deleted",
      );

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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Toolbox Talks"],
        params: idParamSchema,
        body: addAttendeeSchema,
        response: {
          201: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, talkId: id, workerId: body.workerId },
        "[ToolBoxTalks] Attendee added to toolbox talk",
      );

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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Toolbox Talks"],
        params: idParamSchema,
        body: bulkAttendeeSchema,
        response: {
          201: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, talkId: id, count: attendees.length },
        "[ToolBoxTalks] Bulk attendees added to toolbox talk",
      );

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
      schema: {
        tags: ["Toolbox Talks"],
        params: attendeeIdParamSchema,
      },
    },
    async (request, reply) => {
      const { id, attendeeId } = attendeeIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ToolBoxTalkService.removeAttendee(
        id,
        attendeeId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Attendee");
      }

      request.log.info(
        { tenantId, talkId: id, attendeeId },
        "[ToolBoxTalks] Attendee removed from toolbox talk",
      );

      return sendNoContent(reply);
    },
  );
};
