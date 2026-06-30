import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import sensible from "@fastify/sensible";
import rateLimit from "@fastify/rate-limit";
import etag from "@fastify/etag";
import fastifyRawBody from "fastify-raw-body";

import { prisma, tenantContext } from "@pillar/database";
import { redis } from "./common/redis.js";
import { env } from "@pillar/config";
// ── Module Imports (domain-grouped) ──────────────────────────────────────────
import { authRoutes } from "./modules/auth/index.js";
import { projectRoutes } from "./modules/projects/index.js";
import { projectUpdateRoutes } from "./modules/projects/index.js";
import { timelineRoutes } from "./modules/projects/index.js";
import { directoryRoutes } from "./modules/projects/index.js";
import { meetingMinutesRoutes } from "./modules/projects/index.js";
import { activityRoutes } from "./modules/projects/index.js";
import { budgetRoutes } from "./modules/budget/index.js";
import { expenseRoutes } from "./modules/budget/index.js";
import { rfiRoutes } from "./modules/rfis/index.js";
import { taskRoutes } from "./modules/tasks/index.js";
import { dailyReportRoutes } from "./modules/reports/index.js";
import { progressReportRoutes } from "./modules/reports/index.js";
import { weatherDelayRoutes } from "./modules/reports/index.js";
import { inspectionRoutes } from "./modules/field-ops/index.js";
import { punchListRoutes } from "./modules/field-ops/index.js";
import { safetyIncidentRoutes } from "./modules/field-ops/index.js";
import { utilityLocateRoutes } from "./modules/field-ops/index.js";
import { siteLogisticsRoutes } from "./modules/field-ops/index.js";
import { resourceBookingRoutes } from "./modules/field-ops/index.js";
import { toolCribRoutes } from "./modules/field-ops/index.js";
import { wasteManagementRoutes } from "./modules/field-ops/index.js";
import { fipChecklistRoutes } from "./modules/field-ops/index.js";
import { concretePourRoutes } from "./modules/field-ops/index.js";

import { changeOrderRoutes } from "./modules/change-orders/index.js";
import { subcontractorRoutes } from "./modules/subcontractors/index.js";
import { subcontractorPortalRoutes } from "./modules/subcontractors/index.js";
import { equipmentRoutes } from "./modules/equipment/index.js";
import { documentRoutes } from "./modules/documents/index.js";
import { documentVersionRoutes } from "./modules/documents/index.js";
import { photoRoutes } from "./modules/documents/index.js";
import { submittalRoutes } from "./modules/submittals/index.js";
import { blueprintRoutes } from "./modules/documents/index.js";
import { revisionOverlayRoutes } from "./modules/documents/index.js";
import {
  purchaseOrderRoutes,
  biddingRoutes,
} from "./modules/procurement/index.js";
import { vendorRoutes } from "./modules/procurement/index.js";
import { workerRoutes } from "./modules/labor/index.js";
import { shiftRoutes } from "./modules/labor/index.js";
import { capacityRoutes } from "./modules/labor/index.js";
import { timecardRoutes } from "./modules/labor/index.js";
import { materialRoutes } from "./modules/inventory/index.js";
import { vendorRiskRoutes } from "./modules/procurement/index.js";
import { fuelLogRoutes } from "./modules/equipment/index.js";
import { mileageLogRoutes } from "./modules/equipment/index.js";
import { permitRoutes } from "./modules/permits/index.js";
import { bimRoutes } from "./modules/bim/index.js";
import { notificationRoutes } from "./modules/notifications/index.js";
import { invitationRoutes } from "./modules/invitations/index.js";
import { analyticsRoutes } from "./modules/analytics/index.js";
import { searchRoutes } from "./modules/search/index.js";
import { clientPortalRoutes } from "./modules/portals/index.js";
import { retainageRoutes } from "./modules/finance/index.js";
import { checkRunRoutes } from "./modules/finance/index.js";
import { perDiemRoutes } from "./modules/finance/index.js";
import { paymentApplicationRoutes } from "./modules/finance/index.js";
import { lienWaiverRoutes } from "./modules/finance/index.js";
import { ledgerRoutes } from "./modules/finance/index.js";
import { ownerReportRoutes } from "./modules/reports/index.js";
import { insuranceCertificateRoutes } from "./modules/compliance/index.js";
import { toolBoxTalkRoutes } from "./modules/compliance/index.js";
import { workerCertificationRoutes } from "./modules/compliance/index.js";
import { complianceDashboardRoutes } from "./modules/compliance/index.js";
import { safetyIntelligenceRoutes } from "./modules/compliance/index.js";
import { erpConnectionRoutes } from "./modules/erp/index.js";
import { erpWebhookRoutes } from "./modules/erp/index.js";
import {
  tenantPlugin,
  errorHandler,
  authGuardPlugin,
  cachePlugin,
  queuePlugin,
  xssSanitizerPlugin,
} from "./plugins/index.js";
import {
  serializerCompiler,
  validatorCompiler,
  ZodTypeProvider,
} from "fastify-type-provider-zod";

const envToLogger = {
  development: { transport: { target: "pino-pretty" } },
  production: true,
  test: false,
};

export async function buildApp() {
  const app = Fastify({
    logger:
      envToLogger[env.NODE_ENV as keyof typeof envToLogger] ?? true,
    genReqId: () => crypto.randomUUID(),
    bodyLimit: env.MAX_BODY_SIZE,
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
    origin: env.CORS_ORIGIN,
    credentials: true,
  });
  await app.register(sensible);
  await app.register(etag);
  await app.register(jwt, {
    secret: env.JWT_SECRET,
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

  // Global Rate Limiter: runs after tenantPlugin populates request.tenantId
  await app.register(rateLimit, {
    redis: env.NODE_ENV === "test" ? undefined : redis,
    hook: "preHandler",
    global: true,
    timeWindow: "1 minute",
    keyGenerator: (request) => {
      return request.tenantId ? `tenant:${request.tenantId}` : `ip:${request.ip}`;
    },
    max: (request) => {
      return request.tenantId ? 500 : 50;
    },
    errorResponseBuilder: () => ({
      success: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests — please try again later",
      },
    }),
  });

  await app.register(errorHandler);
  await app.register(cachePlugin, { ttl: 300 });
  await app.register(queuePlugin);
  await app.register(xssSanitizerPlugin);

  // Decorate with prisma
  app.decorate("prisma", prisma);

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
