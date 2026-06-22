import type { FastifyRequest, FastifyReply } from "fastify";

export const requireRoles = (allowedRoles: string[]) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.userRole || !allowedRoles.includes(request.userRole)) {
      return reply.status(403).send({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Insufficient role permissions to access this resource",
        },
      });
    }
  };
};

export const requirePermissions = (requiredPermissions: string[]) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.userPermissions) {
      return reply.status(403).send({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Insufficient permissions to access this resource",
        },
      });
    }

    const hasAll = requiredPermissions.every((p) =>
      request.userPermissions!.includes(p),
    );

    if (!hasAll) {
      return reply.status(403).send({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Insufficient permissions to access this resource",
        },
      });
    }
  };
};
