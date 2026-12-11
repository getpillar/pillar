import crypto from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import type { Redis } from "ioredis";
import { z } from "zod";
import {
  authConfig,
  deriveLegacyPillarAIServiceKey,
  pillarAIConfig,
  serverConfig,
} from "@pillar/config";
import { prisma, tenantContext } from "@pillar/database";
import { Role, TTLCache } from "@pillar/shared";
import { redis, createRedisConnection } from "./redis.js";
import { logger } from "./logger.js";

export interface DecodedJwtPayload {
  sub: string;
  tenantId: string;
  type?: string;
  role?: string;
  exp?: number;
  iat?: number;
}

/**
 * Public routes that do not require authentication on the AI microservice.
 */
export const PUBLIC_PATHS = [
  "/health",
  "/health/live",
  "/health/ready",
  "/metrics",
];

export const MEMBERSHIP_CACHE_TTL_SECONDS = 15;
export const MEMBERSHIP_INVALIDATE_CHANNEL = "auth:membership:invalidate";

/**
 * Local in-memory TTL cache retained exclusively for unit test execution and
 * graceful degradation if Redis is temporarily unavailable.
 * In normal production operation, Redis serves as the shared cache across replicas.
 */
export const membershipCache = new TTLCache<Role>(
  MEMBERSHIP_CACHE_TTL_SECONDS * 1000,
);

const getAiMembershipKey = (userId: string, tenantId: string): string =>
  `ai:membership:${userId}:${tenantId}`;

const getApiMembershipKey = (userId: string, tenantId: string): string =>
  `auth:membership:${userId}:${tenantId}`;

function isRedisReady(): boolean {
  return Boolean(
    redis && (redis.status === "ready" || redis.status === "connect"),
  );
}

export async function invalidateMembershipCache(
  userId: string,
  tenantId: string,
): Promise<void> {
  if (tenantId === "*") {
    membershipCache.clear();
  } else {
    membershipCache.delete(`${userId}:${tenantId}`);
  }

  if (isRedisReady()) {
    try {
      const ops: Promise<unknown>[] = [
        redis.publish(
          MEMBERSHIP_INVALIDATE_CHANNEL,
          JSON.stringify({ userId, tenantId }),
        ),
      ];
      if (tenantId !== "*") {
        ops.push(
          redis.del(
            getAiMembershipKey(userId, tenantId),
            getApiMembershipKey(userId, tenantId),
          ),
        );
      }
      await Promise.allSettled(ops);
    } catch (err) {
      logger.warn(
        { err, userId, tenantId },
        "[PillarAI Auth] Failed to propagate membership invalidation to Redis",
      );
    }
  }
}

class AiAuthInvalidationSubscriber {
  private subscriber: Redis | null = null;
  private ownsClient = false;
  private activeSubscribers = 0;

  private handleMessage = (channel: string, message: string): void => {
    if (channel !== MEMBERSHIP_INVALIDATE_CHANNEL) return;
    try {
      const parsed = JSON.parse(message) as {
        userId?: string;
        tenantId?: string;
        profileOnly?: boolean;
      };
      if (!parsed.userId || parsed.profileOnly) return;

      if (parsed.tenantId === "*") {
        membershipCache.clear();
      } else if (parsed.tenantId) {
        membershipCache.delete(`${parsed.userId}:${parsed.tenantId}`);
      }
    } catch (err) {
      logger.warn(
        { err, message },
        "[PillarAI Auth] Failed to parse membership invalidation message",
      );
    }
  };

  public async start(options?: {
    client?: Redis;
    force?: boolean;
  }): Promise<void> {
    this.activeSubscribers++;
    if (this.subscriber) return;

    const isTest = serverConfig.isTest || process.env.VITEST === "true";
    if (isTest && !options?.force && !options?.client) {
      return;
    }

    this.ownsClient = !options?.client;
    const client = options?.client ?? createRedisConnection();
    this.subscriber = client;

    client.on("message", this.handleMessage);
    client.on("ready", () => {
      void client.subscribe(MEMBERSHIP_INVALIDATE_CHANNEL).catch((err) => {
        logger.warn({ err }, "[PillarAI Auth] Failed to resubscribe on ready");
      });
    });

    try {
      await client.subscribe(MEMBERSHIP_INVALIDATE_CHANNEL);
    } catch (err) {
      logger.warn(
        { err },
        "[PillarAI Auth] Failed to subscribe to membership invalidation channel",
      );
    }
  }

  public async stop(): Promise<void> {
    this.activeSubscribers = Math.max(0, this.activeSubscribers - 1);
    if (this.activeSubscribers > 0 || !this.subscriber) return;

    const client = this.subscriber;
    this.subscriber = null;

    client.off?.("message", this.handleMessage);
    try {
      await client.unsubscribe(MEMBERSHIP_INVALIDATE_CHANNEL);
    } catch {
      // ignore
    }

    if (this.ownsClient && typeof client.quit === "function") {
      try {
        await client.quit();
      } catch {
        // ignore
      }
    }
    this.ownsClient = false;
  }
}

export const aiAuthInvalidationSubscriber = new AiAuthInvalidationSubscriber();

/**
 * Pure cryptographic verification of an HS256 JWT using Node.js crypto.
 * No external dependencies required.
 */
export function verifyHS256Jwt(
  token: string,
  secret: string,
): DecodedJwtPayload {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid JWT token format: expected 3 parts");
  }

  const [headerB64, payloadB64, signatureB64] = parts as [
    string,
    string,
    string,
  ];

  // 1. Verify header
  let header: { alg?: string; typ?: string };
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf-8"));
  } catch {
    throw new Error("Invalid JWT header: malformed JSON");
  }

  if (header.alg !== "HS256") {
    throw new Error(
      `Unsupported JWT algorithm: ${header.alg}. Only HS256 is supported`,
    );
  }

  // 2. Verify signature using timing-safe comparison
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");

  const sigBuffer = Buffer.from(signatureB64);
  const expectedSigBuffer = Buffer.from(expectedSig);

  if (
    sigBuffer.length !== expectedSigBuffer.length ||
    !crypto.timingSafeEqual(sigBuffer, expectedSigBuffer)
  ) {
    throw new Error("Invalid JWT signature");
  }

  // 3. Decode and validate payload
  let payload: DecodedJwtPayload;
  try {
    payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8"),
    );
  } catch {
    throw new Error("Invalid JWT payload: malformed JSON");
  }

  if (!payload.sub || typeof payload.sub !== "string") {
    throw new Error("Invalid JWT payload: missing or invalid 'sub' claim");
  }

  if (!payload.tenantId || typeof payload.tenantId !== "string") {
    throw new Error("Invalid JWT payload: missing or invalid 'tenantId' claim");
  }

  // 4. Verify expiration
  if (payload.exp !== undefined) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (nowSeconds >= payload.exp) {
      throw new Error("JWT token has expired");
    }
  }

  return payload;
}

/**
 * Helper to generate HS256 JWT for tests or internal signing.
 */
export function signHS256Jwt(
  payload: {
    sub: string;
    tenantId: string;
    role?: Role | string;
    type?: string;
    exp?: number;
  },
  secret: string,
): string {
  const header = { alg: "HS256", typ: "JWT" };
  const headerB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");
  return `${headerB64}.${payloadB64}.${signature}`;
}

/**
 * Validates M2M service API key using timing-safe comparison.
 * Decoupled from JWT_SECRET: only allows explicitly configured service key (pillarAIConfig.serviceKey).
 * Never accepts JWT_SECRET as an M2M credential.
 */
export function verifyM2MServiceKey(providedKey: string): boolean {
  if (!providedKey || typeof providedKey !== "string") return false;

  const serviceKey = pillarAIConfig.serviceKey;
  if (!serviceKey || typeof serviceKey !== "string") {
    return false;
  }

  // Explicitly reject if providedKey matches JWT_SECRET to prevent credential reuse attacks
  if (authConfig.jwtSecret && providedKey === authConfig.jwtSecret) {
    return false;
  }

  // Explicitly reject deterministic JWT-derived keys in production and staging
  if (
    (serverConfig.isProd || serverConfig.isStaging) &&
    authConfig.jwtSecret &&
    providedKey === deriveLegacyPillarAIServiceKey(authConfig.jwtSecret)
  ) {
    return false;
  }

  const providedBuffer = Buffer.from(providedKey);
  const keyBuffer = Buffer.from(serviceKey);

  if (providedBuffer.length !== keyBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuffer, keyBuffer);
}

/**
 * Fetches the user's role in the given tenant with 15-second Redis-primary caching
 * (falling back to local TTLCache only in tests or Redis outage).
 */
export async function getTenantMembershipRole(
  tenantId: string,
  userId: string,
): Promise<Role | null> {
  const cacheKey = `${userId}:${tenantId}`;

  if (isRedisReady()) {
    try {
      const redisRole = await redis.get(getAiMembershipKey(userId, tenantId));
      if (redisRole) {
        return redisRole as Role;
      }
    } catch (err) {
      logger.warn(
        { err, tenantId, userId },
        "[PillarAI Auth] Redis GET failed for membership cache; falling back to local cache",
      );
      const localRole = membershipCache.get(cacheKey);
      if (localRole) {
        return localRole;
      }
    }
  } else {
    const cachedRole = membershipCache.get(cacheKey);
    if (cachedRole) {
      return cachedRole;
    }
  }

  const membership = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), tenantId, userId },
    () =>
      prisma.tenantMembership.findUnique({
        where: {
          tenantId_userId: {
            tenantId,
            userId,
          },
        },
        select: {
          role: true,
        },
      }),
  );

  if (!membership) {
    return null;
  }

  const role = membership.role as Role;
  if (isRedisReady()) {
    try {
      await redis.set(
        getAiMembershipKey(userId, tenantId),
        role,
        "EX",
        MEMBERSHIP_CACHE_TTL_SECONDS,
      );
      return role;
    } catch (err) {
      logger.warn(
        { err, tenantId, userId },
        "[PillarAI Auth] Redis SET failed for membership cache; storing in local fallback cache",
      );
    }
  }

  membershipCache.set(cacheKey, role);
  return role;
}

declare module "fastify" {
  interface FastifyRequest {
    tenantId?: string;
    userId?: string;
    userRole?: Role;
    isM2M?: boolean;
  }
}

const aiAuthPluginAsync: FastifyPluginAsync = async (fastify) => {
  await aiAuthInvalidationSubscriber.start();
  fastify.addHook("onClose", async () => {
    await aiAuthInvalidationSubscriber.stop();
  });

  fastify.decorateRequest("tenantId", undefined);
  fastify.decorateRequest("userId", undefined);
  fastify.decorateRequest("userRole", undefined);
  fastify.decorateRequest("isM2M", false);

  // 1. Establish request-scoped AsyncLocalStorage via tenantContext.run on onRequest
  fastify.addHook("onRequest", (_request, _reply, done) => {
    const existingStore = tenantContext.getStore();
    if (existingStore) {
      done();
      return;
    }
    tenantContext.run(
      {
        tenantId: undefined,
        userId: undefined,
        telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
      },
      done,
    );
  });

  // 2. Track database telemetry and log on response
  fastify.addHook("onResponse", (request, _reply, done) => {
    const store = tenantContext.getStore();
    if (store?.telemetry && store.telemetry.queryCount > 0) {
      if (store.telemetry.slowQueries > 0) {
        request.log.warn(
          `[DB Telemetry] ${request.method} ${request.routeOptions?.url || request.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
        );
      } else {
        request.log.debug(
          `[DB Telemetry] ${request.method} ${request.routeOptions?.url || request.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
        );
      }
    }
    done();
  });

  fastify.addHook(
    "preHandler",
    async (request: FastifyRequest, reply: FastifyReply) => {
      // 1. Skip public routes
      const pathname = request.url.split("?")[0] ?? "";
      const isPublic = PUBLIC_PATHS.some(
        (path) => pathname === path || pathname.startsWith(path + "/"),
      );
      if (isPublic) {
        return;
      }

      const apiKeyHeader =
        (request.headers["x-api-key"] as string | undefined) ||
        (request.headers["api-key"] as string | undefined);

      const authHeader = request.headers.authorization;

      // 2. Check for M2M API Key Authentication
      if (apiKeyHeader || (authHeader && authHeader.startsWith("ApiKey "))) {
        const apiKey = apiKeyHeader || authHeader?.slice(7).trim() || "";
        if (!verifyM2MServiceKey(apiKey)) {
          return reply.unauthorized("Invalid API key");
        }

        const tenantHeader = request.headers["x-tenant-id"] as
          | string
          | undefined;

        if (!tenantHeader) {
          return reply.badRequest("Missing required x-tenant-id header");
        }

        if (!z.string().uuid().safeParse(tenantHeader).success) {
          return reply.badRequest("Invalid x-tenant-id header format");
        }

        // If body or query contains tenantId, it must match x-tenant-id header
        const body = request.body as Record<string, unknown> | undefined;
        if (
          body?.tenantId &&
          typeof body.tenantId === "string" &&
          body.tenantId !== tenantHeader
        ) {
          return reply.forbidden(
            "Request body tenantId does not match authenticated tenant",
          );
        }

        const query = request.query as Record<string, unknown> | undefined;
        if (
          query?.tenantId &&
          typeof query.tenantId === "string" &&
          query.tenantId !== tenantHeader
        ) {
          return reply.forbidden(
            "Query parameter tenantId does not match authenticated tenant",
          );
        }

        request.isM2M = true;
        request.userId = "system-m2m";
        request.userRole = Role.Admin;
        request.tenantId = tenantHeader;

        const store = tenantContext.getStore();
        if (store) {
          store.tenantId = request.tenantId;
          store.userId = request.userId;
        }

        return;
      }

      // 3. Check for Bearer JWT Authentication
      if (authHeader && authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        let decoded: DecodedJwtPayload;

        try {
          decoded = verifyHS256Jwt(token, authConfig.jwtSecret);
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : "Invalid or expired token";
          return reply.unauthorized(message);
        }

        // Portal and external non-employee tokens are restricted from AI service routes
        if (decoded.type === "subcontractor") {
          return reply.forbidden(
            "Subcontractor tokens are not allowed on AI service",
          );
        }
        if (
          decoded.type === "customer" ||
          (decoded.type !== undefined && decoded.type !== "employee")
        ) {
          return reply.forbidden("Portal tokens are not allowed on AI service");
        }

        request.userId = decoded.sub;

        const tenantHeader = request.headers["x-tenant-id"] as
          | string
          | undefined;
        if (
          tenantHeader &&
          !z.string().uuid().safeParse(tenantHeader).success
        ) {
          return reply.badRequest("Invalid X-Tenant-ID header format");
        }

        const activeTenantId = tenantHeader || decoded.tenantId;

        // Synchronize active tenantId into AsyncLocalStorage BEFORE database queries
        const store = tenantContext.getStore();
        if (store) {
          store.tenantId = activeTenantId;
          store.userId = decoded.sub;
        }

        // Validate tenant membership in DB or cache (scoped with tenantContext)
        const role = await getTenantMembershipRole(activeTenantId, decoded.sub);
        if (!role) {
          if (store) {
            store.tenantId = undefined;
            store.userId = undefined;
          }
          return reply.forbidden("No access to the requested tenant");
        }

        // Multi-tenant protection: If body contains tenantId, it must match activeTenantId
        const body = request.body as Record<string, unknown> | undefined;
        if (
          body?.tenantId &&
          typeof body.tenantId === "string" &&
          body.tenantId !== activeTenantId
        ) {
          if (store) {
            store.tenantId = undefined;
            store.userId = undefined;
          }
          return reply.forbidden(
            "Request body tenantId does not match authenticated tenant",
          );
        }

        request.tenantId = activeTenantId;
        request.userRole = role;
        request.isM2M = false;

        return;
      }

      // 4. Missing credentials
      return reply.unauthorized(
        "Authentication required: provide valid Bearer token or x-api-key",
      );
    },
  );
};

export const aiAuthPlugin: FastifyPluginAsync = aiAuthPluginAsync;
// Set skip-override so decorators and hooks register on parent Fastify instance
Object.defineProperty(aiAuthPlugin, Symbol.for("skip-override"), {
  value: true,
  writable: false,
});

/**
 * Pre-handler RBAC hook for /chat:
 * Only owner, admin, and manager roles can invoke conversational AI.
 */
export async function requireChatRole(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  // M2M calls bypass role checks (authenticated internal services)
  if (request.isM2M) {
    return;
  }

  const role = request.userRole;
  if (
    !role ||
    (role !== Role.Owner && role !== Role.Admin && role !== Role.Manager)
  ) {
    return reply.forbidden(
      "Insufficient permissions: AI chat requires owner, admin, or manager role",
    );
  }
}

/**
 * Resolves all project IDs the authenticated user is permitted to access
 * (explicit ProjectMember assignment or project creator) within the tenant.
 */
export async function getUserAllowedProjectIds(
  tenantId: string,
  userId: string,
): Promise<string[]> {
  return tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), tenantId, userId },
    async () => {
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

      return Array.from(
        new Set([
          ...memberships.map((m) => m.projectId),
          ...createdProjects.map((p) => p.id),
        ]),
      );
    },
  );
}

/**
 * Verifies project-level ACL access (ProjectMember or project creator).
 * M2M service calls and Owner/Admin roles retain tenant-wide access.
 * Sends 403 Forbidden and returns false when access is denied.
 */
export async function verifyProjectAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  projectId: string,
): Promise<boolean> {
  if (
    request.isM2M ||
    request.userRole === Role.Owner ||
    request.userRole === Role.Admin
  ) {
    return true;
  }

  const tenantId = request.tenantId;
  const userId = request.userId;

  if (!tenantId || !userId) {
    reply.forbidden("Authentication and tenant context required");
    return false;
  }

  try {
    return await tenantContext.run(
      { ...(tenantContext.getStore() ?? {}), tenantId, userId },
      async () => {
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
          return true;
        }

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
          return true;
        }

        reply.forbidden("You do not have access to this project");
        return false;
      },
    );
  } catch (error) {
    logger.error(
      { error, tenantId, projectId, userId },
      "[PillarAI Auth] Error verifying project-level access",
    );
    reply.forbidden("Unable to verify project access");
    return false;
  }
}
