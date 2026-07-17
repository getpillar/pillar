import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import * as InvitationService from "@/modules/invitations/services/invitation.service.js";
import { requireTenant } from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendUnauthorized,
  sendBadRequest,
} from "@/common/utils/response.util.js";

const createInvitationSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "manager", "member", "viewer", "client"]),
});

export const invitationRoutes: FastifyPluginAsync = async (fastify) => {
  const authHook = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      return sendUnauthorized(reply, "UNAUTHORIZED", "Authentication required");
    }
  };

  fastify.get(
    "/",
    { preHandler: [authHook, requireTenant] },
    async (request, reply) => {
      const tenantId = request.tenantId!;

      const result = await InvitationService.getPendingInvitations(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        authHook,
        requireTenant,
        requireRoles(["admin", "manager", "owner"]),
      ],
    },
    async (request, reply) => {
      const tenantId = request.tenantId!;
      const userId = request.userId!;

      const body = createInvitationSchema.parse(request.body);

      const result = await InvitationService.createInvitation(
        tenantId,
        userId,
        body,
      );

      if (result.error === "ALREADY_MEMBER") {
        return reply.status(409).send({
          success: false,
          error: {
            code: "ALREADY_MEMBER",
            message: "User is already a member of this organization",
          },
        });
      }

      if (result.error === "ALREADY_INVITED") {
        return reply.status(409).send({
          success: false,
          error: {
            code: "ALREADY_INVITED",
            message: "Invitation already pending for this email",
          },
        });
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get("/validate/:token", async (request, reply) => {
    const { token } = request.params as { token: string };

    const result = await InvitationService.validateInvitationToken(token);

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Invitation");
    }

    return sendSuccess(reply, result.data);
  });

  fastify.post("/accept/:token", async (request, reply) => {
    const { token } = request.params as { token: string };

    const result = await InvitationService.acceptInvitation(
      token,
      request.body || {},
      (payload, options) => fastify.jwt.sign(payload, options),
    );

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Invitation");
    }

    if (result.error === "VALIDATION_ERROR") {
      return sendBadRequest(
        reply,
        "VALIDATION_ERROR",
        "Name (min 2 chars) and password (min 8 chars) required for new user",
      );
    }

    return sendSuccess(reply, result.data);
  });

  fastify.delete(
    "/:id",
    {
      preHandler: [
        authHook,
        requireTenant,
        requireRoles(["admin", "manager", "owner"]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const result = await InvitationService.revokeInvitation(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Invitation");
      }

      return reply.status(204).send();
    },
  );

  fastify.post(
    "/:id/resend",
    {
      preHandler: [
        authHook,
        requireTenant,
        requireRoles(["admin", "manager", "owner"]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const result = await InvitationService.resendInvitation(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Invitation");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
