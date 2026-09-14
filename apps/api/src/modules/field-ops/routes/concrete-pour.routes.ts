import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { requireRoles, requireProjectAccess } from "@/plugins/rbac.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendBadRequest,
} from "@/common/utils/response.util.js";
import {
  concretePourService,
  CreateConcretePourData,
  UpdateConcretePourData,
} from "@/modules/field-ops/services/concrete-pour.service.js";

export const concretePourRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/concrete-pours",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: ["Field Operations", "Concrete Pours"],
        summary: "Get Concrete Pours for a Project",
        params: z.object({
          projectId: z.string().uuid(),
        }),
        querystring: z
          .object({
            page: z.coerce.number().int().positive().optional(),
            limit: z.coerce.number().int().positive().max(100).optional(),
          })
          .optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const query = request.query as
        | { page?: number; limit?: number }
        | undefined;

      const pours = await concretePourService.getPours(
        tenantId,
        projectId,
        query,
      );
      return sendSuccess(reply, pours);
    },
  );

  fastify.post(
    "/projects/:projectId/concrete-pours",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        requireProjectAccess(),
      ],
      schema: {
        tags: ["Field Operations", "Concrete Pours"],
        summary: "Log a New Concrete Pour",
        params: z.object({
          projectId: z.string().uuid(),
        }),
        body: z.object({
          ticketNumber: z.string(),
          supplier: z.string(),
          mixDesign: z.string(),
          volume: z.number(),
          unit: z.string().optional(),
          dispatchTime: z.string().optional(),
          arrivalTime: z.string().optional(),
          pourStartTime: z.string().optional(),
          finishTime: z.string().optional(),
          slump: z.number().optional(),
          airContent: z.number().optional(),
          temperature: z.number().optional(),
          location: z.string().optional(),
          notes: z.string().optional(),
          budgetItemId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      try {
        const pour = await concretePourService.createPour(
          tenantId,
          projectId,
          userId,
          request.body as CreateConcretePourData,
        );
        return sendCreated(reply, pour);
      } catch (error: unknown) {
        return sendBadRequest(reply, "BAD_REQUEST", (error as Error).message);
      }
    },
  );

  fastify.put(
    "/concrete-pours/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Field Operations", "Concrete Pours"],
        summary: "Update a Concrete Pour",
        params: z.object({
          id: z.string().uuid(),
        }),
        body: z.object({
          ticketNumber: z.string().optional(),
          supplier: z.string().optional(),
          mixDesign: z.string().optional(),
          volume: z.number().optional(),
          unit: z.string().optional(),
          dispatchTime: z.string().nullable().optional(),
          arrivalTime: z.string().nullable().optional(),
          pourStartTime: z.string().nullable().optional(),
          finishTime: z.string().nullable().optional(),
          slump: z.number().nullable().optional(),
          airContent: z.number().nullable().optional(),
          temperature: z.number().nullable().optional(),
          location: z.string().nullable().optional(),
          notes: z.string().nullable().optional(),
          budgetItemId: z.string().uuid().nullable().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      try {
        const pour = await concretePourService.updatePour(
          id,
          tenantId,
          request.body as UpdateConcretePourData,
        );
        return sendSuccess(reply, pour);
      } catch (error: unknown) {
        return sendBadRequest(reply, "BAD_REQUEST", (error as Error).message);
      }
    },
  );
};
