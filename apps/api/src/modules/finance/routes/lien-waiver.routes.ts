import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Role,
  createLienWaiverSchema,
  signLienWaiverSchema,
  convertLienWaiverSchema,
  rejectLienWaiverSchema,
} from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as LienWaiverService from "@/modules/finance/services/lien-waiver.service.js";
import {
  sendSuccess,
  sendAccepted,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

export const lienWaiverFilterQuerySchema = z.object({
  status: z.string().optional(),
  type: z.string().optional(),
  vendorId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const lienWaiverTags = ["Finance", "Lien Waivers"];

export const lienWaiverRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. GET /projects/:projectId/lien-waivers
  fastify.get(
    "/projects/:projectId/lien-waivers",
    {
      preHandler: [requireTenant],
      schema: {
        tags: lienWaiverTags,
        summary: "Get Project Lien Waivers",
        params: projectIdParamSchema,
        querystring: lienWaiverFilterQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = (request.query || {}) as z.infer<
        typeof lienWaiverFilterQuerySchema
      >;

      const result = await LienWaiverService.getProjectLienWaivers(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  // 2. GET /lien-waivers/:id
  fastify.get(
    "/lien-waivers/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: lienWaiverTags,
        summary: "Get Lien Waiver by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await LienWaiverService.getLienWaiverById(id, tenantId);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lien waiver");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 3. POST /projects/:projectId/lien-waivers
  fastify.post(
    "/projects/:projectId/lien-waivers",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: lienWaiverTags,
        summary: "Create Lien Waiver",
        params: projectIdParamSchema,
        body: createLienWaiverSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createLienWaiverSchema.parse(request.body);

      const result = await LienWaiverService.createLienWaiver({
        ...body,
        projectId,
        tenantId,
        userId,
      });

      if (result.error === "PROJECT_NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "VENDOR_NOT_FOUND") {
        return sendNotFound(reply, "Vendor");
      }

      return sendAccepted(reply, {
        ...result.data,
        status: "DRAFT_PENDING",
      });
    },
  );

  // 4. POST /lien-waivers/:id/request-signature
  fastify.post(
    "/lien-waivers/:id/request-signature",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: lienWaiverTags,
        summary: "Request Signature for Lien Waiver",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await LienWaiverService.requestLienWaiverSignature(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lien waiver");
      }

      if (result.error === "ALREADY_SIGNED") {
        return sendBadRequest(
          reply,
          "ALREADY_SIGNED",
          "Lien waiver has already been signed.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 5. POST /lien-waivers/:id/sign
  fastify.post(
    "/lien-waivers/:id/sign",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: lienWaiverTags,
        summary: "Sign Lien Waiver",
        params: idParamSchema,
        body: signLienWaiverSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = signLienWaiverSchema.parse(request.body);

      const result = await LienWaiverService.signLienWaiver(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lien waiver");
      }

      if (result.error === "ALREADY_SIGNED") {
        return sendBadRequest(
          reply,
          "ALREADY_SIGNED",
          "Lien waiver has already been signed.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 6. POST /lien-waivers/:id/convert-to-unconditional
  fastify.post(
    "/lien-waivers/:id/convert-to-unconditional",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: lienWaiverTags,
        summary: "Convert Lien Waiver to Unconditional",
        params: idParamSchema,
        body: convertLienWaiverSchema.nullish(),
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = convertLienWaiverSchema.parse(request.body || {}) ?? {};

      const result = await LienWaiverService.convertLienWaiverToUnconditional(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lien waiver");
      }

      if (result.error === "ALREADY_UNCONDITIONAL") {
        return sendBadRequest(
          reply,
          "ALREADY_UNCONDITIONAL",
          "Lien waiver is already unconditional.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 7. POST /lien-waivers/:id/reject
  fastify.post(
    "/lien-waivers/:id/reject",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: lienWaiverTags,
        summary: "Reject Lien Waiver",
        params: idParamSchema,
        body: rejectLienWaiverSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = rejectLienWaiverSchema.parse(request.body);

      const result = await LienWaiverService.rejectLienWaiver(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lien waiver");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 8. DELETE /lien-waivers/:id
  fastify.delete(
    "/lien-waivers/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: lienWaiverTags,
        summary: "Delete Lien Waiver",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await LienWaiverService.deleteLienWaiver(id, tenantId);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lien waiver");
      }

      return sendNoContent(reply);
    },
  );
};
