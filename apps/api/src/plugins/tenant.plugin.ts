import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { tenantContext } from "@pillar/database";
import { TTLCache } from "../common/utils/cache.util.js";
import type { FastifyRequest, FastifyReply } from "fastify";

const PUBLIC_PATHS = [
  "/health",
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/invitations/validate",
  "/api/v1/invitations/accept",
  "/api/v1/client/portal",
];

interface CachedMembership {
  role: string;
  permissions: string[];
}

// Cache valid tenant memberships for 15 seconds to prevent DB hammering while minimizing stale access
export const membershipCache = new TTLCache<CachedMembership>(15 * 1000);

export const invalidateMembershipCache = (userId: string, tenantId: string) => {
  membershipCache.delete(`${userId}:${tenantId}`);
};

const tenantPluginAsync: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest("tenantId", undefined);
  fastify.decorateRequest("userId", undefined);
  fastify.decorateRequest("userRole", undefined);
  fastify.decorateRequest("userPermissions", undefined);

  fastify.addHook("preHandler", async (request, reply) => {
    // Skip for public routes — match exact path or path segment boundary
    const pathname = request.url.split("?")[0];
    const isPublic = PUBLIC_PATHS.some(
      (path) => pathname === path || pathname.startsWith(path + "/"),
    );
    if (isPublic) {
      return;
    }

    try {
      const decoded = await request.jwtVerify<{
        sub: string;
        tenantId: string;
        type?: string;
      }>();

      // Subcontractor portal tokens must not grant access to internal routes.
      // They are only valid on the dedicated /portal/* endpoints.
      if (decoded.type === "subcontractor") {
        return;
      }

      request.userId = decoded.sub;

      const tenantHeader = request.headers["x-tenant-id"] as string | undefined;

      // The active tenant is either passed explicitly via header or inferred from JWT
      const activeTenantId = tenantHeader || decoded.tenantId;

      const cacheKey = `${decoded.sub}:${activeTenantId}`;
      let membershipData = membershipCache.get(cacheKey);

      if (!membershipData) {
        const membership = await fastify.prisma.tenantMembership.findUnique({
          where: {
            tenantId_userId: {
              tenantId: activeTenantId,
              userId: decoded.sub,
            },
          },
        });

        if (membership) {
          membershipData = {
            role: membership.role,
            permissions:
              typeof membership.permissions === "string"
                ? JSON.parse(membership.permissions)
                : (membership.permissions as string[]),
          };
          membershipCache.set(cacheKey, membershipData);
        }
      }

      if (!membershipData) {
        return reply.status(403).send({
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "No access to the requested tenant",
          },
        });
      }

      request.tenantId = activeTenantId;
      request.userRole = membershipData.role;
      request.userPermissions = membershipData.permissions;

      // Sync the resolved tenant ID and user ID to the global Prisma AsyncLocalStorage context
      const store = tenantContext.getStore();
      if (store) {
        store.tenantId = request.tenantId;
        store.userId = request.userId;
      }
    } catch {
      // JWT verification failed — will be handled by auth guard middleware
    }
  });
};

export const tenantPlugin = fp(tenantPluginAsync, {
  name: "tenant-plugin",
});

export const requireTenant = async (
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  if (!request.tenantId) {
    return reply.status(400).send({
      success: false,
      error: { code: "NO_TENANT", message: "Tenant context required" },
    });
  }
};

export const requireUser = async (
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  if (!request.userId) {
    return reply.status(401).send({
      success: false,
      error: { code: "UNAUTHORIZED", message: "User context required" },
    });
  }
};
