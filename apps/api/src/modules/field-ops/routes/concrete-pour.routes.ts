import type { FastifyPluginAsync, RouteHandlerMethod } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  requireRoles,
  requireProjectAccess,
  verifyUserProjectAccess,
} from "@/plugins/rbac.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import {
  concretePourService,
  type CreateConcretePourData,
  type UpdateConcretePourData,
} from "@/modules/field-ops/services/concrete-pour.service.js";

export const createConcretePourBodySchema = z.object({
  ticketNumber: z.string().min(1, "Ticket number is required"),
  supplier: z.string().min(1, "Supplier is required"),
  mixDesign: z.string().min(1, "Mix design is required"),
  volume: z.number().positive("Volume must be greater than 0"),
  unit: z.string().optional().default("CY"),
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
});

export const updateConcretePourBodySchema = z.object({
  ticketNumber: z.string().min(1).optional(),
  supplier: z.string().min(1).optional(),
  mixDesign: z.string().min(1).optional(),
  volume: z.number().positive().optional(),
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
});

const concretePourTags = ["Field Operations", "Concrete Pours"];

export const concretePourRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List concrete pours for a project
  const listPoursHandler: RouteHandlerMethod = async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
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
  };

  fastify.get(
    "/projects/:projectId/concrete-pours",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: concretePourTags,
        summary: "Get Concrete Pours for a Project",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
      },
    },
    listPoursHandler,
  );

  fastify.get(
    "/concrete-pours/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: concretePourTags,
        summary: "Get Concrete Pours for a Project (prefixed alias)",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
      },
    },
    listPoursHandler,
  );

  // 2. Create a concrete pour for a project
  const createPourHandler: RouteHandlerMethod = async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);
    const userId = requireUserId(request);
    const body = createConcretePourBodySchema.parse(request.body);

    try {
      const pour = await concretePourService.createPour(
        tenantId,
        projectId,
        userId,
        body as CreateConcretePourData,
      );
      return sendCreated(reply, pour);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to create concrete pour";
      return sendBadRequest(reply, "BAD_REQUEST", message);
    }
  };

  fastify.post(
    "/projects/:projectId/concrete-pours",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        requireProjectAccess(),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: concretePourTags,
        summary: "Log a New Concrete Pour",
        params: projectIdParamSchema,
        body: createConcretePourBodySchema,
      },
    },
    createPourHandler,
  );

  fastify.post(
    "/concrete-pours/projects/:projectId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        requireProjectAccess(),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: concretePourTags,
        summary: "Log a New Concrete Pour (prefixed alias)",
        params: projectIdParamSchema,
        body: createConcretePourBodySchema,
      },
    },
    createPourHandler,
  );

  // 3. Get concrete pour by ID
  fastify.get(
    "/concrete-pours/:id",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: concretePourTags,
        summary: "Get Concrete Pour by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const pour = await concretePourService.getPourById(id, tenantId);
      if (!pour) {
        return sendNotFound(reply, "Concrete pour");
      }

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        pour.projectId,
      );
      if (!hasAccess) {
        return;
      }

      return sendSuccess(reply, pour);
    },
  );

  // 4. Update a concrete pour (PATCH standard + PUT alias)
  const updatePourHandler: RouteHandlerMethod = async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);
    const body = updateConcretePourBodySchema.parse(request.body);

    const existing = await concretePourService.getPourById(id, tenantId);
    if (!existing) {
      return sendNotFound(reply, "Concrete pour");
    }

    const hasAccess = await verifyUserProjectAccess(
      request,
      reply,
      existing.projectId,
    );
    if (!hasAccess) {
      return;
    }

    try {
      const pour = await concretePourService.updatePour(
        id,
        tenantId,
        body as UpdateConcretePourData,
      );
      return sendSuccess(reply, pour);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to update concrete pour";
      return sendBadRequest(reply, "BAD_REQUEST", message);
    }
  };

  fastify.patch(
    "/concrete-pours/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: concretePourTags,
        summary: "Update a Concrete Pour",
        params: idParamSchema,
        body: updateConcretePourBodySchema,
      },
    },
    updatePourHandler,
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
        tags: concretePourTags,
        summary: "Update a Concrete Pour (legacy alias)",
        params: idParamSchema,
        body: updateConcretePourBodySchema,
      },
    },
    updatePourHandler,
  );

  // 5. Soft-delete a concrete pour
  fastify.delete(
    "/concrete-pours/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: concretePourTags,
        summary: "Soft Delete a Concrete Pour",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const existing = await concretePourService.getPourById(id, tenantId);
      if (!existing) {
        return sendNotFound(reply, "Concrete pour");
      }

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        existing.projectId,
      );
      if (!hasAccess) {
        return;
      }

      await concretePourService.deletePour(id, tenantId);
      return sendNoContent(reply);
    },
  );
};
