import crypto from "node:crypto";
import { Role, Permission } from "@pillar/shared";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import sensible from "@fastify/sensible";
import rateLimit from "@fastify/rate-limit";
import etag from "@fastify/etag";
import compress from "@fastify/compress";
import fastifyCookie from "@fastify/cookie";
import fastifyRawBody from "fastify-raw-body";
import fastifyMultipart from "@fastify/multipart";

import { prisma, tenantContext, dbEventEmitter } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { systemQueue } from "@/common/queues.js";
import { emailService } from "@/common/services/email.service.js";
import { serverConfig, authConfig, pillarAIConfig } from "@pillar/config";
import { pillarAIPublisher } from "@/modules/pillar-ai/index.js";
import {
  invalidateMembershipCache,
  invalidateUserProfileCache,
} from "@/common/services/auth-cache.service.js";

import { registerV1Routes } from "@/routes/v1/index.js";
import { healthRoutes } from "@/modules/health/index.js";
import { registerRecurringJobs } from "@/common/schedulers.js";
import {
  tenantPlugin,
  projectAccessPlugin,
  errorHandler,
  cachePlugin,
  queuePlugin,
  xssSanitizerPlugin,
  idempotencyPlugin,
  swaggerPlugin,
  conflictPlugin,
} from "@/plugins/index.js";
import {
  serializerCompiler,
  validatorCompiler,
  ZodTypeProvider,
} from "fastify-type-provider-zod";

import { logger } from "@/common/logger.js";

/**
 * Models whose mutations affect portfolio-level or project-level analytics
 * (e.g. EVM, Forecaster, Risk Radar, Budget Variance, Equipment Analytics, Safety Intelligence).
 * Normalized to lowercase for robust case-insensitive matching.
 */
export const ANALYTICS_RELEVANT_MODELS = new Set<string>([
  "project",
  "task",
  "budgetitem",
  "expense",
  "changeorder",
  "purchaseorder",
  "paymentapplication",
  "vendorinvoice",
  "safetyincident",
  "safetyrisksnapshot",
  "inspection",
  "compliancealert",
  "insurancecertificate",
  "rfi",
  "weatherdelay",
  "equipment",
  "equipmentassignment",
  "equipmentmaintenance",
  "timecard",
  "resourcebooking",
  "schedulebaseline",
  "projectforecast",
  "projectriskscore",
]);

/**
 * Models whose mutations affect project health or compliance dashboard summaries.
 * Normalized to lowercase for robust case-insensitive matching.
 */
export const DASHBOARD_RELEVANT_MODELS = new Set<string>([
  "project",
  "task",
  "budgetitem",
  "expense",
  "changeorder",
  "purchaseorder",
  "paymentapplication",
  "vendorinvoice",
  "safetyincident",
  "safetyrisksnapshot",
  "inspection",
  "compliancealert",
  "insurancecertificate",
  "rfi",
  "weatherdelay",
  "equipment",
  "equipmentassignment",
  "equipmentmaintenance",
  "timecard",
  "resourcebooking",
  "schedulebaseline",
  "projectforecast",
  "projectriskscore",
]);

export const isAnalyticsRelevantModel = (model: string): boolean =>
  ANALYTICS_RELEVANT_MODELS.has((model || "").toLowerCase());

export const isDashboardRelevantModel = (model: string): boolean =>
  DASHBOARD_RELEVANT_MODELS.has((model || "").toLowerCase());

export async function buildApp() {
  const app = Fastify({
    loggerInstance: logger,
    genReqId: () => crypto.randomUUID(),
    bodyLimit: serverConfig.maxBodySize,
    trustProxy: serverConfig.trustedProxies,
    rewriteUrl: (req) => {
      const url = req.url;
      if (!url) return "/";

      const versionHeader =
        req.headers["x-api-version"] || req.headers["accept-version"];

      // If the URL already explicitly contains a version (e.g. /api/v1/...), do not rewrite
      if (url.match(/^\/api\/v\d+\//) || url.match(/^\/api\/v\d+$/)) {
        return url;
      }

      // If there's a version header and it's an API route (e.g. /api/projects), rewrite to include version
      if (
        versionHeader &&
        typeof versionHeader === "string" &&
        url.startsWith("/api/")
      ) {
        return `/api/v${versionHeader}${url.slice(4)}`;
      }

      // Fallback: If no version header but it's an API route, default to v1
      if (url.startsWith("/api/")) {
        return `/api/v1${url.slice(4)}`;
      }

      return url || "/";
    },
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Setup AsyncLocalStorage via lexically scoped run() for strict database tenant isolation and telemetry
  app.addHook("onRequest", (_request, _reply, done) => {
    tenantContext.run(
      {
        tenantId: undefined,
        userId: undefined,
        captureOldData: true,
        telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
      },
      done,
    );
  });

  app.addHook("onResponse", (request, _reply, done) => {
    const store = tenantContext.getStore();
    if (store?.telemetry && store.telemetry.queryCount > 0) {
      if (store.telemetry.slowQueries > 0) {
        request.log.warn(
          `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
        );
      } else {
        request.log.debug(
          `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
        );
      }
    }
    done();
  });

  // Register plugins
  await app.register(helmet, {
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  });
  await app.register(cors, {
    origin: serverConfig.corsOrigin,
    credentials: true,
  });
  await app.register(sensible);
  await app.register(compress, {
    global: true,
    threshold: 1024,
    encodings: ["gzip", "deflate"],
  });
  await app.register(etag);
  await app.register(jwt, {
    secret: authConfig.jwtSecret,
    sign: { algorithm: "HS256" },
    verify: { algorithms: ["HS256"] },
  });
  await app.register(fastifyCookie, {
    secret: authConfig.cookieSecret,
  });

  await app.register(fastifyRawBody, {
    field: "rawBody",
    global: false, // Must opt-in per route via config: { rawBody: true }
    encoding: "utf8",
    runFirst: true,
  });

  await app.register(fastifyMultipart, {
    limits: {
      fileSize: 50 * 1024 * 1024, // 50 MB max file upload size
    },
  });

  // Custom plugins
  await app.register(tenantPlugin);
  await app.register(projectAccessPlugin);

  await app.register(rateLimit, {
    ...(!serverConfig.isTest ? { redis } : {}),
    hook: "preHandler",
    global: true,
    allowList: serverConfig.isTest ? () => true : undefined,
    timeWindow: "1 minute",
    keyGenerator: (request) => {
      return request.tenantId
        ? `tenant:${request.tenantId}`
        : `ip:${request.ip}`;
    },
    max: (request) => {
      return request.tenantId ? 500 : 50;
    },
  });

  await app.register(errorHandler);
  await app.register(cachePlugin, { ttl: 300 });
  await app.register(queuePlugin);
  await app.register(xssSanitizerPlugin);
  await app.register(idempotencyPlugin);
  await app.register(swaggerPlugin);

  // Decorate with prisma
  app.decorate("prisma", prisma);
  await app.register(conflictPlugin);

  // Listen for database mutations to automatically invalidate caches & trigger PillarAI domain events
  const onMutation = ({
    model,
    operation,
    tenantId,
    userId,
    newData,
    oldData,
  }: {
    model: string;
    operation: string;
    tenantId: string;
    userId?: string;
    newData?: unknown;
    oldData?: unknown;
  }) => {
    app.log.debug(
      `[Cache] Event-driven invalidation for ${model} (${operation}) in tenant ${tenantId}`,
    );

    const normalizedModel = (model || "").toLowerCase();
    const newRecord =
      newData && typeof newData === "object"
        ? (newData as Record<string, unknown>)
        : undefined;
    const oldRecord =
      oldData && typeof oldData === "object"
        ? (oldData as Record<string, unknown>)
        : undefined;

    if (normalizedModel === "tenantmembership") {
      const targetUserId =
        (typeof newRecord?.userId === "string" && newRecord.userId) ||
        (typeof oldRecord?.userId === "string" && oldRecord.userId) ||
        undefined;
      if (targetUserId && tenantId) {
        invalidateMembershipCache(targetUserId, tenantId).catch((e) => {
          app.log.error(
            { err: e, tenantId, targetUserId, model, operation },
            "[AuthCache] Error invalidating membership cache on mutation",
          );
        });
      }
    } else if (normalizedModel === "user") {
      const targetUserId =
        (typeof newRecord?.id === "string" && newRecord.id) ||
        (typeof oldRecord?.id === "string" && oldRecord.id) ||
        undefined;
      if (targetUserId) {
        const inv =
          newRecord?.isActive === false
            ? invalidateMembershipCache(targetUserId, "*")
            : invalidateUserProfileCache(targetUserId);
        inv.catch((e) => {
          app.log.error(
            { err: e, targetUserId, model, operation },
            "[AuthCache] Error invalidating user cache on mutation",
          );
        });
      }
    }

    if (pillarAIConfig.enabled) {
      pillarAIPublisher
        .classifyAndPublish(
          model,
          operation,
          (newData as Record<string, unknown>) || null,
          tenantId,
          userId,
          (oldData as Record<string, unknown>) || null,
        )
        .catch((e) =>
          app.log.error(
            { err: e, tenantId, userId, model, operation },
            "[PillarAI] Error publishing domain event",
          ),
        );
    }

    // Invalidate lists associated with this model
    const modelPattern = `*${model.toLowerCase()}*:${tenantId}:list:*`;
    app.cache
      .invalidateByTenantAndPattern(tenantId, modelPattern)
      .catch((e) => {
        app.log.error(
          { err: e, tenantId, model, operation, pattern: modelPattern },
          "[Cache] Error invalidating model cache",
        );
      });

    // Invalidate analytics/summary caches only when the mutated model affects analytics
    if (isAnalyticsRelevantModel(model)) {
      const analyticsPattern = `*analytics*:${tenantId}:*`;
      app.cache
        .invalidateByTenantAndPattern(tenantId, analyticsPattern)
        .catch((e) => {
          app.log.error(
            { err: e, tenantId, model, operation, pattern: analyticsPattern },
            "[Cache] Error invalidating analytics cache",
          );
        });
    }

    // Invalidate dashboard caches only when the mutated model affects dashboards
    if (isDashboardRelevantModel(model)) {
      const dashboardPattern = `*:${tenantId}:*dashboard*`;
      app.cache
        .invalidateByTenantAndPattern(tenantId, dashboardPattern)
        .catch((e) => {
          app.log.error(
            { err: e, tenantId, model, operation, pattern: dashboardPattern },
            "[Cache] Error invalidating dashboard cache",
          );
        });
    }
  };

  dbEventEmitter.on("mutation", onMutation);

  // Bridge audit logs to BullMQ only as an async fallback when not already persisted synchronously in tx
  const onAuditLog = (payload: unknown) => {
    if (
      payload &&
      typeof payload === "object" &&
      (payload as { persistedSync?: boolean }).persistedSync === true
    ) {
      return;
    }
    systemQueue
      .add("write-audit-log", payload, {
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: true,
      })
      .catch((e) => {
        app.log.error({ err: e, payload }, "[Audit] Failed to queue audit log");
      });
  };

  dbEventEmitter.on("audit:log", onAuditLog);

  // Comprehensive health check & probes (/health, /health/live, /health/ready)
  await app.register(healthRoutes, { prefix: "/health" });

  await app.register(registerV1Routes, { prefix: "/api/v1" });

  // Graceful shutdown
  app.addHook("onClose", async () => {
    dbEventEmitter.off("mutation", onMutation);
    dbEventEmitter.off("audit:log", onAuditLog);
    emailService.close();
    await prisma.$disconnect();
  });

  // Register recurring background maintenance jobs (token cleanup, etc.) when running in non-test mode
  if (!serverConfig.isTest) {
    void registerRecurringJobs();
  }

  return app;
}

// Type augmentation for Fastify
declare module "fastify" {
  interface FastifyInstance {
    prisma: typeof prisma;
  }
  interface FastifyRequest {
    tenantId?: string;
    userId?: string;
    userRole?: Role;
    userPermissions?: Permission[];
    projectId?: string;
    ticketAuth?: string;
  }
}
