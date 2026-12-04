import type { FastifyRequest, FastifyReply } from "fastify";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { sendForbidden } from "@/common/utils/response.util.js";
import { Role, type Permission } from "@pillar/shared";
import { logger } from "@/common/logger.js";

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

export interface ProjectAccessOptions {
  paramName?: string;
}

export const PROJECT_ACCESS_CACHE_TTL_SECONDS = 30;

export const generateProjectAccessCacheKey = (
  tenantId: string,
  projectId: string,
  userId: string,
): string => `project-access:${tenantId}:${projectId}:${userId}`;

export interface ProjectAccessScope {
  userId?: string;
  userRole?: Role | string;
  allowedProjectIds?: string[];
}

/**
 * Resolves the restricted set of project IDs for non-Owner/non-Admin users.
 * Returns `undefined` when caller has tenant-wide visibility (Owner/Admin or no scope passed),
 * or `[]` (fail closed) if a non-admin caller is missing `userId`.
 */
export async function resolveRestrictedProjectIds(
  tenantId: string,
  scope?: ProjectAccessScope,
): Promise<string[] | undefined> {
  if (!scope) {
    return undefined;
  }
  if (scope.allowedProjectIds !== undefined) {
    return scope.allowedProjectIds;
  }
  if (scope.userRole === Role.Owner || scope.userRole === Role.Admin) {
    return undefined;
  }
  if (!scope.userId) {
    return [];
  }
  return getUserAllowedProjectIds(tenantId, scope.userId);
}

/**
 * Computes a Prisma `projectId` filter respecting both an optional requested projectId
 * and a restricted user's allowed project IDs.
 */
export function resolveScopedProjectFilter(
  requestedProjectId: string | undefined,
  allowedProjectIds: string[] | undefined,
): string | { in: string[] } | undefined {
  if (allowedProjectIds !== undefined) {
    if (requestedProjectId) {
      return allowedProjectIds.includes(requestedProjectId)
        ? requestedProjectId
        : { in: [] };
    }
    return { in: allowedProjectIds };
  }
  return requestedProjectId;
}

/**
 * Returns a deterministic cache scope partition key ("admin", "user:<id>", or "anon")
 * so list/portfolio caches for Owners/Admins never leak into restricted users' responses.
 */
export function getScopeCacheSuffix(scope?: ProjectAccessScope): string {
  if (!scope) return "unscoped";
  if (scope.allowedProjectIds !== undefined) {
    return `projects:${[...scope.allowedProjectIds].sort().join(",")}`;
  }
  if (scope.userRole === Role.Owner || scope.userRole === Role.Admin) {
    return "admin";
  }
  return scope.userId ? `user:${scope.userId}` : "anon";
}

export const invalidateProjectAccessCache = async (
  tenantId: string,
  projectId: string,
  userId: string,
): Promise<void> => {
  await Promise.all([
    cacheService.del(
      generateProjectAccessCacheKey(tenantId, projectId, userId),
    ),
    cacheService.del(`user-allowed-projects:${tenantId}:${userId}`),
  ]);
};

export async function getUserAllowedProjectIds(
  tenantId: string,
  userId: string,
): Promise<string[]> {
  const cacheKey = `user-allowed-projects:${tenantId}:${userId}`;
  const cached = await cacheService.get<string[]>(cacheKey);
  if (cached) {
    return cached;
  }

  const [memberships, createdProjects] = await Promise.all([
    prisma.projectMember.findMany({
      where: {
        userId,
        tenantId,
        deletedAt: null,
      },
      select: { projectId: true },
    }),
    prisma.project.findMany({
      where: {
        createdBy: userId,
        tenantId,
        deletedAt: null,
      },
      select: { id: true },
    }),
  ]);

  const allowedProjectIds = Array.from(
    new Set([
      ...memberships.map((m) => m.projectId),
      ...createdProjects.map((p) => p.id),
    ]),
  );

  await cacheService.set(
    cacheKey,
    allowedProjectIds,
    PROJECT_ACCESS_CACHE_TTL_SECONDS,
  );
  return allowedProjectIds;
}

export async function verifyUserProjectAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  projectId: string,
): Promise<boolean> {
  // Owner and Admin roles have full administrative bypass across the tenant
  if (request.userRole === Role.Owner || request.userRole === Role.Admin) {
    return true;
  }

  const tenantId = request.tenantId;
  const userId = request.userId;

  if (!tenantId || !userId) {
    sendForbidden(
      reply,
      "FORBIDDEN",
      "Authentication and tenant context required",
    );
    return false;
  }

  const cacheKey = generateProjectAccessCacheKey(tenantId, projectId, userId);
  const cached = await cacheService.get<boolean>(cacheKey);

  if (cached === true) {
    return true;
  }
  if (cached === false) {
    sendForbidden(reply, "FORBIDDEN", "You do not have access to this project");
    return false;
  }

  try {
    // 1. Check ProjectMember membership
    const membership = await prisma.projectMember.findFirst({
      where: {
        projectId,
        tenantId,
        userId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (membership) {
      await cacheService.set(cacheKey, true, PROJECT_ACCESS_CACHE_TTL_SECONDS);
      return true;
    }

    // 2. Creator fallback: Creator always has access to their project
    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        tenantId,
        createdBy: userId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (project) {
      await cacheService.set(cacheKey, true, PROJECT_ACCESS_CACHE_TTL_SECONDS);
      return true;
    }

    // Denied: Cache negative result for 15s to prevent hammering
    await cacheService.set(cacheKey, false, 15);
    sendForbidden(reply, "FORBIDDEN", "You do not have access to this project");
    return false;
  } catch (error) {
    logger.error(
      { error, tenantId, projectId, userId },
      "Error evaluating project-level access",
    );
    sendForbidden(reply, "FORBIDDEN", "Unable to verify project access");
    return false;
  }
}

export const requireProjectAccess = (options?: ProjectAccessOptions) => {
  const paramName = options?.paramName ?? "projectId";

  return async (request: FastifyRequest, reply: FastifyReply) => {
    // Owner and Admin roles have full administrative bypass across the tenant
    if (request.userRole === Role.Owner || request.userRole === Role.Admin) {
      return;
    }

    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Authentication and tenant context required",
      );
    }

    const params = (request.params ?? {}) as Record<string, unknown>;
    const query = (request.query ?? {}) as Record<string, unknown>;
    const body = (request.body ?? {}) as Record<string, unknown>;

    // eslint-disable-next-line security/detect-object-injection
    const projectId = (params[paramName] ??
      params["projectId"] ??
      query["projectId"] ??
      request.projectId ??
      (paramName === "id" ? params["id"] : undefined) ??
      body["projectId"]) as string | undefined;

    if (!projectId || typeof projectId !== "string") {
      return sendForbidden(reply, "FORBIDDEN", "Project context required");
    }

    await verifyUserProjectAccess(request, reply, projectId);
  };
};

declare module "fastify" {
  interface FastifyRequest {
    tenantId?: string;
    userId?: string;
    userRole?: Role;
    userPermissions?: Permission[];
    projectId?: string;
  }
}
