import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import fp from "fastify-plugin";
import { z } from "zod";
import { tenantContext } from "@pillar/database";
import {
  membershipCache,
  invalidateMembershipCache,
  getCachedMembership,
  setCachedMembership,
  authInvalidationSubscriber,
  type CachedMembership,
} from "@/common/services/auth-cache.service.js";
import {
  sendBadRequest,
  sendUnauthorized,
  sendForbidden,
} from "@/common/utils/response.util.js";
import { Role, Permission, DEFAULT_ROLE_PERMISSIONS } from "@pillar/shared";

const PUBLIC_PATHS = [
  "/health",
  "/metrics",
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/reset-password",
  "/api/v1/invitations/validate",
  "/api/v1/invitations/accept",
  "/api/v1/client/portal",
  "/client/portal",
  "/api/v1/client/view",
  "/client/view",
  "/api/v1/customer/auth",
  "/customer/auth",
  "/api/v1/customer",
  "/customer",
  "/api/v1/sub-portal/auth",
  "/sub-portal/auth",
  "/api/v1/sub-portal",
  "/sub-portal",
  "/api/v1/billing/webhook",
  "/billing/webhook",
  "/api/v1/erp/webhooks",
  "/erp/webhooks",
  "/api/v1/email/webhooks",
  "/email/webhooks",
  "/api/v1/sso/discover",
  "/sso/discover",
  "/api/v1/sso/oidc",
  "/sso/oidc",
  "/api/v1/sso/saml",
  "/sso/saml",
  "/api/v1/sso/exchange",
  "/sso/exchange",
  "/api/v1/scim/v2",
  "/scim/v2",
];

export { membershipCache, invalidateMembershipCache };

const tenantPluginAsync: FastifyPluginAsync = async (fastify) => {
  await authInvalidationSubscriber.start();
  fastify.addHook("onClose", async () => {
    await authInvalidationSubscriber.stop();
  });

  fastify.decorateRequest("tenantId", undefined);
  fastify.decorateRequest("userId", undefined);
  fastify.decorateRequest("userRole", undefined);
  fastify.decorateRequest("userPermissions", undefined);
  fastify.decorateRequest("ticketAuth", undefined);

  fastify.addHook("preHandler", async (request, reply) => {
    // Skip for public routes — match exact path or path segment boundary
    const pathname = request.url.split("?")[0] ?? "";
    const isPublic = PUBLIC_PATHS.some(
      (path) => pathname === path || pathname.startsWith(path + "/"),
    );
    if (isPublic) {
      return;
    }

    try {
      const rawToken = request.ticketAuth
        ? request.ticketAuth.replace(/^Bearer\s+/i, "")
        : undefined;

      const decoded = rawToken
        ? await request.server.jwt.verify<{
            sub: string;
            tenantId: string;
            type?: string;
          }>(rawToken)
        : await request.jwtVerify<{
            sub: string;
            tenantId: string;
            type?: string;
          }>();

      // Portal tokens (subcontractor or customer) must not grant access to internal routes.
      // Dedicated portal guards handle their authentication, scoping, and data boundaries.
      if (
        decoded.type === "subcontractor" ||
        decoded.type === "customer" ||
        (decoded.type !== undefined && decoded.type !== "employee")
      ) {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "Portal tokens are not allowed on this route",
        );
      }

      request.userId = decoded.sub;

      const preLookupStore = tenantContext.getStore();
      if (preLookupStore) {
        preLookupStore.userId = decoded.sub;
      }

      const tenantHeader = request.headers["x-tenant-id"] as string | undefined;

      if (tenantHeader && !z.string().uuid().safeParse(tenantHeader).success) {
        return sendBadRequest(
          reply,
          "BAD_REQUEST",
          "Invalid X-Tenant-ID header format",
        );
      }

      // The active tenant is either passed explicitly via header or inferred from JWT
      const isCrossTenant = Boolean(
        tenantHeader && tenantHeader !== decoded.tenantId,
      );
      const activeTenantId = tenantHeader || decoded.tenantId;

      let membershipData: CachedMembership | undefined = isCrossTenant
        ? undefined
        : await getCachedMembership(decoded.sub, activeTenantId);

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
          const rawPermissions =
            typeof membership.permissions === "string"
              ? JSON.parse(membership.permissions)
              : (membership.permissions as string[]);

          const parsedPermissions = z
            .array(z.nativeEnum(Permission))
            .safeParse(rawPermissions);
          const validPermissions = parsedPermissions.success
            ? parsedPermissions.data
            : [];

          const role = membership.role as Role;
          // If membership has custom permissions configured, use them.
          // Otherwise, inherit default permissions for the assigned role.
          const defaultPerms =
            role === Role.Owner
              ? DEFAULT_ROLE_PERMISSIONS[Role.Owner]
              : role === Role.Admin
                ? DEFAULT_ROLE_PERMISSIONS[Role.Admin]
                : role === Role.Manager
                  ? DEFAULT_ROLE_PERMISSIONS[Role.Manager]
                  : role === Role.Member
                    ? DEFAULT_ROLE_PERMISSIONS[Role.Member]
                    : role === Role.Viewer
                      ? DEFAULT_ROLE_PERMISSIONS[Role.Viewer]
                      : role === Role.Client
                        ? DEFAULT_ROLE_PERMISSIONS[Role.Client]
                        : [];
          const effectivePermissions =
            validPermissions.length > 0 ? validPermissions : defaultPerms;

          membershipData = {
            role,
            permissions: effectivePermissions,
          };

          // Only cache if it's the primary tenant to prevent cache poisoning/staleness
          // across cross-tenant boundary switches.
          if (!isCrossTenant) {
            await setCachedMembership(
              decoded.sub,
              activeTenantId,
              membershipData,
            );
          }
        }
      }

      if (!membershipData) {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "No access to the requested tenant",
        );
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
    return sendBadRequest(reply, "NO_TENANT", "Tenant context required");
  }
};

export const requireUser = async (
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  if (!request.userId) {
    return sendUnauthorized(reply, "UNAUTHORIZED", "User context required");
  }
};

/**
 * Safely extract tenantId from a request that has passed through auth guard.
 * Throws an error if missing — this should never happen in a properly guarded route.
 */
export function requireTenantId(request: FastifyRequest): string {
  const tenantId = request.tenantId;
  if (!tenantId) {
    throw new Error(
      "tenantId missing from request, route may not be properly guarded",
    );
  }
  return tenantId;
}

/**
 * Safely extract userId from a request that has passed through auth guard.
 */
export function requireUserId(request: FastifyRequest): string {
  const userId = request.userId;
  if (!userId) {
    throw new Error(
      "userId missing from request, route may not be properly guarded",
    );
  }
  return userId;
}
