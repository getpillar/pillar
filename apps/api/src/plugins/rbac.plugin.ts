import type { FastifyRequest, FastifyReply } from "fastify";
import { sendForbidden } from "@/common/utils/response.util.js";
import { Role, type Permission } from "@pillar/shared";

export const requireRoles = (allowedRoles: Role[]) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.userRole || !allowedRoles.includes(request.userRole)) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Insufficient role permissions to access this resource",
      );
    }
  };
};

export const requirePermissions = (requiredPermissions: Permission[]) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    // Owner and Admin roles have full administrative bypass across the tenant
    if (request.userRole === Role.Owner || request.userRole === Role.Admin) {
      return;
    }

    if (!request.userPermissions || request.userPermissions.length === 0) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Insufficient permissions to access this resource",
      );
    }

    const hasAll = requiredPermissions.every((p) =>
      request.userPermissions!.includes(p),
    );

    if (!hasAll) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Insufficient permissions to access this resource",
      );
    }
  };
};

export const requireAnyPermission = (permissions: Permission[]) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    // Owner and Admin roles have full administrative bypass across the tenant
    if (request.userRole === Role.Owner || request.userRole === Role.Admin) {
      return;
    }

    if (!request.userPermissions || request.userPermissions.length === 0) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Insufficient permissions to access this resource",
      );
    }

    const hasAny = permissions.some((p) =>
      request.userPermissions!.includes(p),
    );

    if (!hasAny) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Insufficient permissions to access this resource",
      );
    }
  };
};
