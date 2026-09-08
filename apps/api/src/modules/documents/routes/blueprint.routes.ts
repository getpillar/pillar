import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Role,
  createBlueprintPinSchema,
  updateBlueprintPinSchema,
} from "@pillar/shared";
import * as BlueprintService from "@/modules/documents/services/blueprint.service.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

const projectIdParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
});

const documentVersionIdParamSchema = z.object({
  documentVersionId: z.string().uuid("Invalid document version ID"),
});

const pinIdParamSchema = z.object({
  id: z.string().uuid("Invalid pin ID"),
});

export const blueprintRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await BlueprintService.getApprovedBlueprints(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/pins/:documentVersionId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { documentVersionId } = documentVersionIdParamSchema.parse(
        request.params,
      );
      const tenantId = requireTenantId(request);

      const result = await BlueprintService.getBlueprintPins(
        documentVersionId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/pins",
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

      const data = createBlueprintPinSchema.parse(request.body);

      const result = await BlueprintService.createBlueprintPin({
        ...data,
        tenantId,
        userId,
      });

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/pins/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = pinIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const data = updateBlueprintPinSchema.parse(request.body);

      const result = await BlueprintService.updateBlueprintPin(
        id,
        tenantId,
        data,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/pins/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id } = pinIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      await BlueprintService.deleteBlueprintPin(id, tenantId);

      return sendNoContent(reply);
    },
  );
};
