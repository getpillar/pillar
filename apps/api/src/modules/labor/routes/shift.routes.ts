import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
  successResponseSchema,
  paginatedResponseSchema,
} from "@/common/schemas/common.schema.js";
import {
  workerIdParamSchema,
  shiftDateQuerySchema,
} from "@/modules/labor/schemas/labor.schema.js";
import {
  Role,
  createShiftAssignmentSchema,
  updateShiftAssignmentSchema,
  bulkCreateShiftSchema,
} from "@pillar/shared";
import * as ShiftService from "@/modules/labor/services/shift.service.js";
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
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";

const shiftTags = ["Labor", "Shifts"];

export const shiftRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: shiftTags,
        summary: "List project shifts with date filters and pagination",
        params: projectIdParamSchema,
        querystring: shiftDateQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const query = shiftDateQuerySchema.parse(request.query ?? {});

      const result = await ShiftService.getProjectShifts(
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
    "/workers/:workerId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: shiftTags,
        summary: "List worker shifts with date filters and pagination",
        params: workerIdParamSchema,
        querystring: shiftDateQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { workerId } = workerIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const query = shiftDateQuerySchema.parse(request.query ?? {});

      const result = await ShiftService.getWorkerShifts(
        workerId,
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

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: shiftTags,
        summary: "Create a shift assignment",
        body: createShiftAssignmentSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createShiftAssignmentSchema.parse(request.body);

      const result = await ShiftService.createShiftAssignment({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "CONFLICT") {
        return sendConflict(
          reply,
          "CONFLICT",
          "Worker already assigned during this time",
        );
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
        tags: shiftTags,
        summary: "Update a shift assignment",
        params: idParamSchema,
        body: updateShiftAssignmentSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateShiftAssignmentSchema.parse(request.body);

      const result = await ShiftService.updateShiftAssignment(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Shift");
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
        tags: shiftTags,
        summary: "Delete a shift assignment",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ShiftService.deleteShiftAssignment(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Shift");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/bulk",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: shiftTags,
        summary: "Bulk create shift assignments",
        body: bulkCreateShiftSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = bulkCreateShiftSchema.parse(request.body);

      const result = await ShiftService.bulkCreateShifts({
        ...body,
        tenantId,
        userId,
      });

      return sendCreated(reply, result.data);
    },
  );
};
