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

const filterQuerySchema = z.object({
  status: z.string().optional(),
  type: z.string().optional(),
  vendorId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const lienWaiverRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /finance/projects/:projectId/lien-waivers
  fastify.get(
    "/projects/:projectId/lien-waivers",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = filterQuerySchema.parse(request.query || {});

      const result = await LienWaiverService.getProjectLienWaivers(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  // GET /finance/lien-waivers/:id
  fastify.get(
    "/lien-waivers/:id",
    { preHandler: [requireTenant] },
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

  // POST /finance/projects/:projectId/lien-waivers
  fastify.post(
    "/projects/:projectId/lien-waivers",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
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

  // POST /finance/lien-waivers/:id/request-signature
  fastify.post(
    "/lien-waivers/:id/request-signature",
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

  // POST /finance/lien-waivers/:id/sign
  fastify.post(
    "/lien-waivers/:id/sign",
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

  // POST /finance/lien-waivers/:id/convert-to-unconditional
  fastify.post(
    "/lien-waivers/:id/convert-to-unconditional",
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
      const userId = requireUserId(request);
      const body = convertLienWaiverSchema.parse(request.body || {});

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

  // POST /finance/lien-waivers/:id/reject
  fastify.post(
    "/lien-waivers/:id/reject",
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

  // DELETE /finance/lien-waivers/:id
  fastify.delete(
    "/lien-waivers/:id",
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

      const result = await LienWaiverService.deleteLienWaiver(id, tenantId);
      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Lien waiver");
      }

      return sendNoContent(reply);
    },
  );
};
