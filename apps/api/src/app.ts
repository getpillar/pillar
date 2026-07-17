import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import sensible from "@fastify/sensible";
import rateLimit from "@fastify/rate-limit";
import etag from "@fastify/etag";
import fastifyRawBody from "fastify-raw-body";

import { prisma, tenantContext, dbEventEmitter } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { serverConfig, authConfig } from "@pillar/config";

import { analyticsRoutes } from "@/modules/analytics/index.js";
import { authRoutes } from "@/modules/auth/index.js";
import { bimRoutes } from "@/modules/bim/index.js";
import { budgetRoutes, expenseRoutes } from "@/modules/budget/index.js";
import { changeOrderRoutes } from "@/modules/change-orders/index.js";
import {
  complianceDashboardRoutes,
  insuranceCertificateRoutes,
  safetyIntelligenceRoutes,
  toolBoxTalkRoutes,
  workerCertificationRoutes,
} from "@/modules/compliance/index.js";
import {
  blueprintRoutes,
  documentRoutes,
  documentVersionRoutes,
  photoRoutes,
  revisionOverlayRoutes,
} from "@/modules/documents/index.js";
import {
  equipmentRoutes,
  fuelLogRoutes,
  mileageLogRoutes,
} from "@/modules/equipment/index.js";
import { erpConnectionRoutes, erpWebhookRoutes } from "@/modules/erp/index.js";
import {
  concretePourRoutes,
  fipChecklistRoutes,
  inspectionRoutes,
  punchListRoutes,
  resourceBookingRoutes,
  safetyIncidentRoutes,
  siteLogisticsRoutes,
  toolCribRoutes,
  utilityLocateRoutes,
  wasteManagementRoutes,
} from "@/modules/field-ops/index.js";
import {
  checkRunRoutes,
  ledgerRoutes,
  lienWaiverRoutes,
  paymentApplicationRoutes,
  perDiemRoutes,
  retainageRoutes,
  cashFlowRoutes,
} from "@/modules/finance/index.js";
import { materialRoutes } from "@/modules/inventory/index.js";
import { invitationRoutes } from "@/modules/invitations/index.js";
import {
  capacityRoutes,
  shiftRoutes,
  timecardRoutes,
  workerRoutes,
} from "@/modules/labor/index.js";
import { notificationRoutes } from "@/modules/notifications/index.js";
import { permitRoutes } from "@/modules/permits/index.js";
import {
  clientPortalRoutes,
  customerAuthRoutes,
  customerPortalRoutes,
} from "@/modules/portals/index.js";
import {
  biddingRoutes,
  purchaseOrderRoutes,
  vendorRiskRoutes,
  vendorRoutes,
} from "@/modules/procurement/index.js";
import {
  activityRoutes,
  directoryRoutes,
  meetingMinutesRoutes,
  projectRoutes,
  projectUpdateRoutes,
  timelineRoutes,
} from "@/modules/projects/index.js";
import { propertyRoutes } from "@/modules/properties/index.js";
import { crmRoutes } from "@/modules/crm/index.js";
import {
  dailyReportRoutes,
  ownerReportRoutes,
  progressReportRoutes,
  weatherDelayRoutes,
} from "@/modules/reports/index.js";
import { rfiRoutes } from "@/modules/rfis/index.js";
import { searchRoutes } from "@/modules/search/index.js";
import {
  subcontractorPortalRoutes,
  subcontractorRoutes,
} from "@/modules/subcontractors/index.js";
import { submittalRoutes } from "@/modules/submittals/index.js";
import { taskRoutes } from "@/modules/tasks/index.js";
import {
  tenantPlugin,
  errorHandler,
  authGuardPlugin,
  cachePlugin,
  queuePlugin,
  xssSanitizerPlugin,
  idempotencyPlugin,
} from "@/plugins/index.js";
import {
  serializerCompiler,
  validatorCompiler,
  ZodTypeProvider,
} from "fastify-type-provider-zod";

import { logger } from "@/common/logger.js";

export async function buildApp() {
  const app = Fastify({
    loggerInstance: logger,
    genReqId: () => crypto.randomUUID(),
    bodyLimit: serverConfig.maxBodySize,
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

  // Setup AsyncLocalStorage for strict database tenant isolation and telemetry
  app.addHook("onRequest", (_request, _reply, done) => {
    tenantContext.run(
      {
        tenantId: undefined,
        userId: undefined,
        telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
      },
      () => {
        done();
      },
    );
  });

  app.addHook("onResponse", (request, _reply, done) => {
    const store = tenantContext.getStore();
    if (store?.telemetry && store.telemetry.queryCount > 0) {
      request.log.info(
        `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
      );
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
  await app.register(etag);
  await app.register(jwt, {
    secret: authConfig.jwtSecret,
    sign: { algorithm: "HS256" },
    verify: { algorithms: ["HS256"] },
  });

  await app.register(fastifyRawBody, {
    field: "rawBody",
    global: false, // Must opt-in per route via config: { rawBody: true }
    encoding: "utf8",
    runFirst: true,
  });

  // Custom plugins
  await app.register(tenantPlugin);

  await app.register(rateLimit, {
    ...(!serverConfig.isTest ? { redis } : {}),
    hook: "preHandler",
    global: true,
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

  // Decorate with prisma
  app.decorate("prisma", prisma);

  // Listen for database mutations to automatically invalidate caches
  dbEventEmitter.on("mutation", ({ model, operation, tenantId }) => {
    app.log.debug(
      `[Cache] Event-driven invalidation for ${model} (${operation}) in tenant ${tenantId}`,
    );

    // Invalidate lists associated with this model
    app.cache
      .invalidateByPattern(`*${model.toLowerCase()}*:${tenantId}:list:*`)
      .catch((e) => {
        app.log.warn(`[Cache] Error invalidating model cache: ${e}`);
      });

    // Always invalidate analytics/summary caches as they aggregate across many models
    app.cache.invalidateByPattern(`*analytics*:${tenantId}:*`).catch((e) => {
      app.log.warn(`[Cache] Error invalidating analytics cache: ${e}`);
    });
  });

  // Health check
  app.get("/health", async () => ({
    status: "ok",
    timestamp: new Date().toISOString(),
  }));

  // PUBLIC ROUTES (no auth required)
  await app.register(authRoutes, { prefix: "/api/v1/auth" });

  // Invitations & client portal have mixed public/private routes
  // — they handle auth per-route internally
  await app.register(invitationRoutes, { prefix: "/api/v1/invitations" });
  await app.register(clientPortalRoutes, { prefix: "/api/v1/client" });
  await app.register(customerAuthRoutes, { prefix: "/api/v1/customer/auth" });
  await app.register(customerPortalRoutes, { prefix: "/api/v1/customer" });

  await app.register(subcontractorPortalRoutes, {
    prefix: "/api/v1/sub-portal",
  });

  // ERP Webhooks (no auth required)
  await app.register(erpWebhookRoutes, { prefix: "/api/v1/erp/webhooks" });

  // PROTECTED ROUTES (auth guard applied to all)
  await app.register(
    async function protectedRoutes(instance) {
      await instance.register(authGuardPlugin);

      // Core
      await instance.register(projectRoutes, { prefix: "/projects" });
      await instance.register(propertyRoutes);
      await instance.register(crmRoutes, { prefix: "/crm" });
      await instance.register(taskRoutes, { prefix: "/tasks" });

      // Budget & Expenses
      await instance.register(budgetRoutes, { prefix: "/budget" });
      await instance.register(expenseRoutes, { prefix: "/expenses" });

      // Daily Reports
      await instance.register(dailyReportRoutes, {
        prefix: "/daily-reports",
      });

      // Subcontractor Management
      await instance.register(subcontractorRoutes, {
        prefix: "/subcontractors",
      });

      // Permit Tracker
      await instance.register(permitRoutes, { prefix: "/permits" });

      // Photo Documentation
      await instance.register(photoRoutes, { prefix: "/photos" });

      // Activity Timeline
      await instance.register(activityRoutes, { prefix: "/activity" });

      // Project Timeline/Gantt
      await instance.register(timelineRoutes, { prefix: "/timeline" });

      // RFI (Request for Information)
      await instance.register(rfiRoutes, { prefix: "/rfis" });

      // Equipment/Asset Tracking
      await instance.register(equipmentRoutes, { prefix: "/equipment" });

      // Notifications & Communication
      await instance.register(notificationRoutes, {
        prefix: "/notifications",
      });
      await instance.register(projectUpdateRoutes);

      // Analytics
      await instance.register(analyticsRoutes, { prefix: "/analytics" });

      // Global Search
      await instance.register(searchRoutes, { prefix: "/search" });

      // Documents & Submittals
      await instance.register(documentRoutes, { prefix: "/documents" });
      await instance.register(documentVersionRoutes, {
        prefix: "/document-versions",
      });
      await instance.register(submittalRoutes, { prefix: "/submittals" });
      await instance.register(blueprintRoutes, { prefix: "/blueprints" });
      await instance.register(revisionOverlayRoutes, {
        prefix: "/revision-overlay",
      });
      await instance.register(purchaseOrderRoutes, {
        prefix: "/purchase-orders",
      });
      await instance.register(biddingRoutes, {
        prefix: "/bidding",
      });
      await instance.register(vendorRoutes, { prefix: "/vendors" });
      await instance.register(workerRoutes, { prefix: "/workers" });
      await instance.register(shiftRoutes, { prefix: "/shifts" });
      await instance.register(capacityRoutes, { prefix: "/capacity" });
      await instance.register(timecardRoutes, { prefix: "/timecards" });
      await instance.register(materialRoutes, { prefix: "/materials" });
      await instance.register(vendorRiskRoutes, { prefix: "/vendor-risk" });
      await instance.register(fuelLogRoutes, { prefix: "/fuel-logs" });
      await instance.register(mileageLogRoutes, { prefix: "/mileage-logs" });
      await instance.register(bimRoutes, { prefix: "/bim" });

      // Inspections
      await instance.register(inspectionRoutes, { prefix: "/inspections" });

      // Punch List
      await instance.register(punchListRoutes, { prefix: "/punch-list" });

      // Safety Incidents
      await instance.register(safetyIncidentRoutes, {
        prefix: "/safety-incidents",
      });

      // Compliance Tracking (Phase 8.1, 8.2, 8.3)
      await instance.register(insuranceCertificateRoutes, {
        prefix: "/insurance-certificates",
      });
      await instance.register(toolBoxTalkRoutes, {
        prefix: "/tool-box-talks",
      });
      await instance.register(workerCertificationRoutes, {
        prefix: "/worker-certifications",
      });
      await instance.register(complianceDashboardRoutes, {
        prefix: "/compliance",
      });
      await instance.register(safetyIntelligenceRoutes, {
        prefix: "/safety-intelligence",
      });

      // Financial Compliance & Reports
      await instance.register(lienWaiverRoutes, { prefix: "/finance" });
      await instance.register(ownerReportRoutes, { prefix: "/reports" });

      // ERP Integration
      await instance.register(erpConnectionRoutes, {
        prefix: "/erp/connections",
      });

      // Retainage Tracking
      await instance.register(retainageRoutes, {
        prefix: "/retainage",
      });

      await instance.register(cashFlowRoutes, {
        prefix: "/finance",
      });

      // Utility Locates
      await instance.register(utilityLocateRoutes, {
        prefix: "/utility-locates",
      });

      // Site Logistics
      await instance.register(siteLogisticsRoutes, {
        prefix: "/site-logistics",
      });

      // Resource Bookings
      await instance.register(resourceBookingRoutes, {
        prefix: "/resource-bookings",
      });

      // Tool Crib & Key Management
      await instance.register(toolCribRoutes, {
        prefix: "/tool-crib",
      });

      // Waste Management & Dumpster Tracking
      await instance.register(wasteManagementRoutes, {
        prefix: "/waste-management",
      });

      // First-In-Place (FIP) Checklists
      await instance.register(fipChecklistRoutes, {
        prefix: "/fip-checklists",
      });

      // Concrete Pours
      await instance.register(concretePourRoutes);

      // Change Orders
      await instance.register(changeOrderRoutes, {
        prefix: "/change-orders",
      });

      // Progress Reports
      await instance.register(progressReportRoutes, {
        prefix: "/reports",
      });

      // Project Directory
      await instance.register(directoryRoutes, {
        prefix: "/directory",
      });

      // Weather Delays
      await instance.register(weatherDelayRoutes, {
        prefix: "/weather-delays",
      });

      // Meeting Minutes
      await instance.register(meetingMinutesRoutes, {
        prefix: "/meetings",
      });

      // Check Runs
      await instance.register(checkRunRoutes, {
        prefix: "/check-runs",
      });

      // Ledger
      await instance.register(ledgerRoutes);

      // Per Diem
      await instance.register(perDiemRoutes, {
        prefix: "/per-diem",
      });

      // Payment Applications
      await instance.register(paymentApplicationRoutes, {
        prefix: "/finance/payment-applications",
      });
    },
    { prefix: "/api/v1" },
  );

  // Graceful shutdown
  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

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
    userRole?: string;
    userPermissions?: string[];
  }
}
