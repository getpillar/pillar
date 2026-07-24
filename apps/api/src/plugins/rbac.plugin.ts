import type { FastifyRequest, FastifyReply } from "fastify";
import { sendForbidden } from "@/common/utils/response.util.js";
import type { Role, Permission } from "@pillar/shared";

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
    if (!request.userPermissions) {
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
