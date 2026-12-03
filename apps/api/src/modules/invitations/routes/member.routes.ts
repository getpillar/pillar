import { Role, Permission } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";

import {
  idParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles, requireAnyPermission } from "@/plugins/rbac.plugin.js";
import * as InvitationService from "@/modules/invitations/services/invitation.service.js";
import {
  requireTenant,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendForbidden,
  sendNoContent,
} from "@/common/utils/response.util.js";
import { updateMemberSchema } from "@/modules/invitations/schemas/invitation.schema.js";

const memberTags = ["Team Management", "Members"];

export const memberRoutes: FastifyPluginAsync = async (fastify) => {
  // List all members of current tenant
  fastify.get(
    "/",
    {
      preHandler: [
        requireTenant,
        requireRoles([
          Role.Owner,
          Role.Admin,
          Role.Manager,
          Role.Member,
          Role.Viewer,
        ]),
      ],
      schema: {
        tags: memberTags,
        summary: "List all members of current tenant",
        querystring: paginationQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = paginationQuerySchema.parse(request.query ?? {});
      const result = await InvitationService.getTenantMembers(tenantId, query);
      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  // Update member role and permissions (Admin/Owner or MANAGE_ROLES permission)
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireAnyPermission([
          Permission.MANAGE_ROLES,
          Permission.MANAGE_USERS,
        ]),
      ],
      schema: {
        tags: memberTags,
        summary: "Update member role and permissions",
        params: idParamSchema,
        body: updateMemberSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = updateMemberSchema.parse(request.body);

      const result = await InvitationService.updateMemberPermissions(
        tenantId,
        id,
        body,
        request.userRole,
        userId,
        request.userPermissions,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Member");
      }

      if (result.error === "CANNOT_MODIFY_SELF") {
        return sendForbidden(
          reply,
          "CANNOT_MODIFY_SELF",
          result.message || "You cannot modify your own role or permissions",
        );
      }

      if (result.error === "CANNOT_DEMOTE_OWNER") {
        return sendForbidden(
          reply,
          "CANNOT_DEMOTE_OWNER",
          "The organization owner cannot be demoted",
        );
      }

      if (result.error === "FORBIDDEN") {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          result.message || "You do not have permission to modify this member",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Remove member from tenant
  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireAnyPermission([Permission.MANAGE_USERS]),
      ],
      schema: {
        tags: memberTags,
        summary: "Remove member from tenant",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await InvitationService.removeTenantMember(
        tenantId,
        id,
        userId,
        request.userRole,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Member");
      }

      if (result.error === "CANNOT_REMOVE_OWNER") {
        return sendForbidden(
          reply,
          "CANNOT_REMOVE_OWNER",
          "The organization owner cannot be removed",
        );
      }

      if (result.error === "CANNOT_REMOVE_SELF") {
        return sendForbidden(
          reply,
          "CANNOT_REMOVE_SELF",
          "You cannot remove yourself from the organization",
        );
      }

      if (result.error === "FORBIDDEN") {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "You do not have permission to remove this member",
        );
      }

      return sendNoContent(reply);
    },
  );
};
