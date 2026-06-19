import type {
  FastifyPluginAsync,
  FastifyRequest,
  FastifyReply,
} from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import { requireRole } from "../../../plugins/authorize.plugin.js";
import * as InvitationService from "../services/invitation.service.js";

const createInvitationSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "manager", "member", "viewer", "client"]),
});



export const invitationRoutes: FastifyPluginAsync = async (fastify) => {
  const authHook = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
    }

    if (!request.tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }
  };

  fastify.get("/", { preHandler: authHook }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const result = await InvitationService.getPendingInvitations(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.post(
    "/",
    { preHandler: [authHook, requireRole("admin", "manager", "owner")] },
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

      return reply.status(201).send({
        success: true,
        data: result.data,
        message: "Invitation created. In production, an email would be sent.",
      });
    },
  );

  fastify.get("/validate/:token", async (request, reply) => {
    const { token } = request.params as { token: string };

    const result = await InvitationService.validateInvitationToken(token);

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "INVALID_TOKEN",
          message: "Invalid or expired invitation",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/accept/:token", async (request, reply) => {
    const { token } = request.params as { token: string };

    const result = await InvitationService.acceptInvitation(
      token,
      request.body || {},
      (payload, options) => fastify.jwt.sign(payload, options),
    );

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "INVALID_TOKEN",
          message: "Invalid or expired invitation",
        },
      });
    }

    if (result.error === "VALIDATION_ERROR") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            "Name (min 2 chars) and password (min 8 chars) required for new user",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: [authHook, requireRole("admin", "manager", "owner")] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const result = await InvitationService.revokeInvitation(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: "Invitation not found or already accepted",
          },
        });
      }

      return reply.status(204).send();
    },
  );

  fastify.post(
    "/:id/resend",
    { preHandler: [authHook, requireRole("admin", "manager", "owner")] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const result = await InvitationService.resendInvitation(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Invitation not found" },
        });
      }

      return reply.send({
        success: true,
        data: result.data,
        message: "Invitation resent with new token.",
      });
    },
  );
};
