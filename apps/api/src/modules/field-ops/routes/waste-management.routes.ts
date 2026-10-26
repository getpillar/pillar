import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
  CreateDumpsterSwapSchema,
  UpdateDumpsterSwapSchema,
} from "@pillar/shared";
import * as WasteManagementService from "@/modules/field-ops/services/waste-management.service.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

const wasteManagementTags = ["Field Operations", "Waste Management"];

export const wasteManagementRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: wasteManagementTags,
        summary: "Get Dumpster Swaps for a Project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WasteManagementService.getDumpsterSwaps(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/summary",
    {
      preHandler: [requireTenant],
      schema: {
        tags: wasteManagementTags,
        summary: "Get Dumpster Swap Summary for a Project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WasteManagementService.getDumpsterSwapSummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: wasteManagementTags,
        summary: "Get Dumpster Swap by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WasteManagementService.getDumpsterSwapById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Dumpster swap");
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
        tags: wasteManagementTags,
        summary: "Create a Dumpster Swap",
        body: CreateDumpsterSwapSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateDumpsterSwapSchema.parse(request.body);

      const result = await WasteManagementService.createDumpsterSwap({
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
        tags: wasteManagementTags,
        summary: "Update a Dumpster Swap",
        params: idParamSchema,
        body: UpdateDumpsterSwapSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateDumpsterSwapSchema.parse(request.body);

      const result = await WasteManagementService.updateDumpsterSwap(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Dumpster swap");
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
        tags: wasteManagementTags,
        summary: "Delete a Dumpster Swap",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WasteManagementService.deleteDumpsterSwap(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Dumpster swap");
      }

      return sendNoContent(reply);
    },
  );
};
