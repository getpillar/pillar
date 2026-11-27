import crypto from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { authConfig, pillarAIConfig } from "@pillar/config";
import { prisma, tenantContext } from "@pillar/database";
import { Role, TTLCache } from "@pillar/shared";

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
export const PUBLIC_PATHS = ["/health"];

/**
 * In-memory TTL cache for user tenant membership roles to prevent
 * excessive database queries on high-frequency AI endpoints.
 */

export const membershipCache = new TTLCache<Role>(15 * 1000);

export function invalidateMembershipCache(
  userId: string,
  tenantId: string,
): void {
  membershipCache.delete(`${userId}:${tenantId}`);
}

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

  const providedBuffer = Buffer.from(providedKey);
  const keyBuffer = Buffer.from(serviceKey);

  if (providedBuffer.length !== keyBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuffer, keyBuffer);
}

/**
 * Fetches the user's role in the given tenant with 15-second TTL caching.
 */
export async function getTenantMembershipRole(
  tenantId: string,
  userId: string,
): Promise<Role | null> {
  const cacheKey = `${userId}:${tenantId}`;
  const cachedRole = membershipCache.get(cacheKey);
  if (cachedRole) {
    return cachedRole;
  }

  const membership = await prisma.tenantMembership.findUnique({
    where: {
      tenantId_userId: {
        tenantId,
        userId,
      },
    },
    select: {
      role: true,
    },
  });

  if (!membership) {
    return null;
  }

  const role = membership.role as Role;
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

        // Subcontractor tokens are restricted to dedicated subcontractor portal
        if (decoded.type === "subcontractor") {
          return reply.forbidden(
            "Subcontractor tokens are not allowed on AI service",
          );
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
