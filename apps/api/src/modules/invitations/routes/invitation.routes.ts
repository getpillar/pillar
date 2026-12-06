import { Role, canAssignRole } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";

import {
  idParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import * as InvitationService from "@/modules/invitations/services/invitation.service.js";
import { requireAuth } from "@/plugins/auth-guard.plugin.js";
import {
  requireTenant,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendUnauthorized,
  sendForbidden,
  sendBadRequest,
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";
import {
  createInvitationSchema,
  acceptInvitationSchema,
  tokenParamSchema,
} from "@/modules/invitations/schemas/invitation.schema.js";
import { cookieOptions } from "@/modules/auth/routes/auth.routes.js";

const invitationTags = ["Team Management", "Invitations"];

export const invitationRoutes: FastifyPluginAsync = async (fastify) => {
  // ── Public Routes (Unauthenticated) ──

  fastify.get(
    "/validate/:token",
    {
      schema: {
        tags: invitationTags,
        summary: "Validate invitation token",
        params: tokenParamSchema,
      },
    },
    async (request, reply) => {
      const { token } = tokenParamSchema.parse(request.params);

      const result = await InvitationService.validateInvitationToken(token);

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Invitation");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/accept/:token",
    {
      schema: {
        tags: invitationTags,
        summary: "Accept an invitation",
        params: tokenParamSchema,
        body: acceptInvitationSchema,
      },
    },
    async (request, reply) => {
      const { token } = tokenParamSchema.parse(request.params);
      const body = acceptInvitationSchema.parse(request.body || {});

      let authenticatedUserId: string | undefined;
      if (request.headers.authorization?.startsWith("Bearer ")) {
        try {
          const decoded = await request.jwtVerify<{
            sub: string;
            tenantId?: string;
            type?: string;
          }>();
          if (!decoded?.type || decoded.type === "employee") {
            authenticatedUserId = decoded?.sub;
          }
        } catch {
          // Proceed as unauthenticated if token verification fails
        }
      }

      const result = await InvitationService.acceptInvitation(
        token,
        body,
        (payload, options) => fastify.jwt.sign(payload, options),
        authenticatedUserId,
      );

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Invitation");
      }

      if (result.error === "VALIDATION_ERROR") {
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          result.message ||
            "Name (min 2 chars) and password (min 8 chars) required for new user",
        );
      }

      if (result.error === "UNAUTHORIZED") {
        return sendUnauthorized(
          reply,
          "UNAUTHORIZED",
          result.message || "Invalid credentials for existing account",
        );
      }

      if (result.error === "SEAT_LIMIT_REACHED") {
        return sendBadRequest(
          reply,
          "SEAT_LIMIT_REACHED",
          result.message ||
            "Tenant seat limit reached. Upgrade your subscription to add team members.",
        );
      }

      if (
        typeof reply.setCookie === "function" &&
        result.data?.tokens?.refreshToken
      ) {
        reply.setCookie(
          "refreshToken",
          result.data.tokens.refreshToken,
          cookieOptions,
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // ── Protected Routes (Scoped with requireAuth & requireTenant) ──

  await fastify.register(async (protectedApp) => {
    protectedApp.addHook("preHandler", requireAuth);

    protectedApp.get(
      "/",
      {
        preHandler: [requireTenant],
        schema: {
          tags: invitationTags,
          summary: "Get pending invitations for tenant",
          querystring: paginationQuerySchema,
        },
      },
      async (request, reply) => {
        const tenantId = requireTenantId(request);
        const query = paginationQuerySchema.parse(request.query ?? {});

        const result = await InvitationService.getPendingInvitations(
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

    protectedApp.post(
      "/",
      {
        preHandler: [
          requireTenant,
          requireRoles([Role.Admin, Role.Manager, Role.Owner]),
        ],
        schema: {
          tags: invitationTags,
          summary: "Create a new organization invitation",
          body: createInvitationSchema,
        },
      },
      async (request, reply) => {
        const tenantId = requireTenantId(request);
        const userId = requireUserId(request);

        const body = createInvitationSchema.parse(request.body);

        if (!canAssignRole(request.userRole, body.role)) {
          return sendForbidden(
            reply,
            "FORBIDDEN",
            "You do not have permission to invite a user with this role",
          );
        }

        const result = await InvitationService.createInvitation(
          tenantId,
          userId,
          body,
        );

        if (result.error === "FORBIDDEN") {
          return sendForbidden(
            reply,
            "FORBIDDEN",
            result.message ||
              "You do not have permission to invite a user with this role",
          );
        }

        if (result.error === "ALREADY_MEMBER") {
          return sendConflict(
            reply,
            "ALREADY_MEMBER",
            "User is already a member of this organization",
          );
        }

        if (result.error === "ALREADY_INVITED") {
          return sendConflict(
            reply,
            "ALREADY_INVITED",
            "Invitation already pending for this email",
          );
        }

        if (result.error === "SEAT_LIMIT_REACHED") {
          return sendBadRequest(
            reply,
            "SEAT_LIMIT_REACHED",
            result.message ||
              "Tenant seat limit reached. Upgrade your subscription to invite additional team members.",
          );
        }

        return sendCreated(reply, result.data);
      },
    );

    protectedApp.delete(
      "/:id",
      {
        preHandler: [
          requireTenant,
          requireRoles([Role.Admin, Role.Manager, Role.Owner]),
        ],
        schema: {
          tags: invitationTags,
          summary: "Revoke pending invitation",
          params: idParamSchema,
        },
      },
      async (request, reply) => {
        const { id } = idParamSchema.parse(request.params);
        const tenantId = requireTenantId(request);

        const result = await InvitationService.revokeInvitation(
          id,
          tenantId,
          request.userRole,
        );

        if (result.error === "FORBIDDEN") {
          return sendForbidden(
            reply,
            "FORBIDDEN",
            result.message ||
              "You do not have permission to revoke this invitation",
          );
        }

        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Invitation");
        }

        return sendNoContent(reply);
      },
    );

    protectedApp.post(
      "/:id/resend",
      {
        preHandler: [
          requireTenant,
          requireRoles([Role.Admin, Role.Manager, Role.Owner]),
        ],
        schema: {
          tags: invitationTags,
          summary: "Resend an invitation",
          params: idParamSchema,
        },
      },
      async (request, reply) => {
        const { id } = idParamSchema.parse(request.params);
        const tenantId = requireTenantId(request);

        const result = await InvitationService.resendInvitation(
          id,
          tenantId,
          request.userRole,
        );

        if (result.error === "FORBIDDEN") {
          return sendForbidden(
            reply,
            "FORBIDDEN",
            result.message ||
              "You do not have permission to resend this invitation",
          );
        }

        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Invitation");
        }

        return sendSuccess(reply, result.data);
      },
    );
  });
};
