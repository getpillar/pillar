import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import sensible from "@fastify/sensible";
import rateLimit from "@fastify/rate-limit";
import etag from "@fastify/etag";

import { prisma, tenantContext } from "@pillar/database";
// ── Module Imports (domain-grouped) ──────────────────────────────────────────
import { authRoutes } from "./modules/auth/routes/auth.routes.js";
import { projectRoutes } from "./modules/projects/routes/project.routes.js";
import { projectUpdateRoutes } from "./modules/projects/routes/project-updates.routes.js";
import { timelineRoutes } from "./modules/projects/routes/timeline.routes.js";
import { directoryRoutes } from "./modules/projects/routes/directory.routes.js";
import { meetingMinutesRoutes } from "./modules/projects/routes/meeting-minutes.routes.js";
import { activityRoutes } from "./modules/projects/routes/activity.routes.js";
import { budgetRoutes } from "./modules/budget/routes/budget.routes.js";
import { expenseRoutes } from "./modules/budget/routes/expense.routes.js";
import { rfiRoutes } from "./modules/rfis/routes/rfi.routes.js";
import { taskRoutes } from "./modules/tasks/routes/task.routes.js";
import { dailyReportRoutes } from "./modules/reports/routes/daily-report.routes.js";
import { progressReportRoutes } from "./modules/reports/routes/progress-report.routes.js";
import { weatherDelayRoutes } from "./modules/reports/routes/weather-delay.routes.js";
import { inspectionRoutes } from "./modules/field-ops/routes/inspection.routes.js";
import { punchListRoutes } from "./modules/field-ops/routes/punch-list.routes.js";
import { safetyIncidentRoutes } from "./modules/field-ops/routes/safety-incident.routes.js";
import { utilityLocateRoutes } from "./modules/field-ops/routes/utility-locate.routes.js";
import { siteLogisticsRoutes } from "./modules/field-ops/routes/site-logistics.routes.js";
import { resourceBookingRoutes } from "./modules/field-ops/routes/resource-booking.routes.js";
import { toolCribRoutes } from "./modules/field-ops/routes/tool-crib.routes.js";
import { wasteManagementRoutes } from "./modules/field-ops/routes/waste-management.routes.js";
import { fipChecklistRoutes } from "./modules/field-ops/routes/fip-checklist.routes.js";

import { changeOrderRoutes } from "./modules/change-orders/routes/change-order.routes.js";
import { subcontractorRoutes } from "./modules/subcontractors/routes/subcontractor.routes.js";
import { subcontractorPortalRoutes } from "./modules/subcontractors/routes/subcontractor-portal.routes.js";
import { equipmentRoutes } from "./modules/equipment/routes/equipment.routes.js";
import { documentRoutes } from "./modules/documents/routes/document.routes.js";
import { documentVersionRoutes } from "./modules/documents/routes/document-version.routes.js";
import { photoRoutes } from "./modules/documents/routes/photo.routes.js";
import { submittalRoutes } from "./modules/submittals/routes/submittal.routes.js";
import { blueprintRoutes } from "./modules/documents/routes/blueprint.routes.js";
import { revisionOverlayRoutes } from "./modules/documents/routes/revision-overlay.routes.js";
import { purchaseOrderRoutes } from "./modules/procurement/routes/purchase-order.routes.js";
import { vendorRoutes } from "./modules/procurement/routes/vendor.routes.js";
import { workerRoutes } from "./modules/labor/routes/worker.routes.js";
import { shiftRoutes } from "./modules/labor/routes/shift.routes.js";
import { capacityRoutes } from "./modules/labor/routes/capacity.routes.js";
import { timecardRoutes } from "./modules/labor/routes/timecard.routes.js";
import { materialRoutes } from "./modules/inventory/routes/material.routes.js";
import { vendorRiskRoutes } from "./modules/procurement/routes/vendor-risk.routes.js";
import { fuelLogRoutes } from "./modules/equipment/routes/fuel-log.routes.js";
import { mileageLogRoutes } from "./modules/equipment/routes/mileage-log.routes.js";
import { permitRoutes } from "./modules/permits/routes/permit.routes.js";
import bimRoutes from "./modules/bim/routes/bim.routes.js";
import { notificationRoutes } from "./modules/notifications/routes/notification.routes.js";
import { invitationRoutes } from "./modules/invitations/routes/invitation.routes.js";
import { analyticsRoutes } from "./modules/analytics/routes/analytics.routes.js";
import { searchRoutes } from "./modules/search/routes/search.routes.js";
import { clientPortalRoutes } from "./modules/portals/routes/client-portal.routes.js";
import { retainageRoutes } from "./modules/finance/routes/retainage.routes.js";
import { checkRunRoutes } from "./modules/finance/routes/check-run.routes.js";
import { perDiemRoutes } from "./modules/finance/routes/per-diem.routes.js";
import { lienWaiverRoutes } from "./modules/finance/routes/lien-waiver.routes.js";
import { ownerReportRoutes } from "./modules/reports/routes/owner-report.routes.js";
import { insuranceCertificateRoutes } from "./modules/compliance/routes/insurance-certificate.routes.js";
import { toolBoxTalkRoutes } from "./modules/compliance/routes/tool-box-talk.routes.js";
import { workerCertificationRoutes } from "./modules/compliance/routes/worker-certification.routes.js";
import { complianceDashboardRoutes } from "./modules/compliance/routes/compliance-dashboard.routes.js";
import { safetyIntelligenceRoutes } from "./modules/compliance/routes/safety-intelligence.routes.js";
import { erpConnectionRoutes } from "./modules/erp/routes/erp-connection.routes.js";
import { erpWebhookRoutes } from "./modules/erp/routes/erp-webhook.routes.js";
import { tenantPlugin } from "./plugins/tenant.plugin.js";
import { errorHandler } from "./plugins/error.plugin.js";
import { authGuardPlugin } from "./plugins/auth-guard.plugin.js";
import { cachePlugin } from "./plugins/cache.plugin.js";
import { queuePlugin } from "./plugins/queue.plugin.js";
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
      envToLogger[process.env.NODE_ENV as keyof typeof envToLogger] ?? true,
    genReqId: () => crypto.randomUUID(),
    bodyLimit: process.env.MAX_BODY_SIZE
      ? parseInt(process.env.MAX_BODY_SIZE, 10)
      : 5 * 1024 * 1024, // Default to 5MB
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
  await app.register(helmet);
  await app.register(cors, {
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    credentials: true,
  });
  await app.register(sensible);
  await app.register(etag);
  await app.register(rateLimit, { max: 100, timeWindow: "1 minute" });
  if (!process.env.JWT_SECRET) {
    throw new Error(
      "JWT_SECRET environment variable is required. The server cannot start without it.",
    );
  }
  await app.register(jwt, {
    secret: process.env.JWT_SECRET,
  });

  // Custom plugins
  await app.register(tenantPlugin);
  await app.register(errorHandler);
  await app.register(cachePlugin, { ttl: 300 });
  await app.register(queuePlugin);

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

      // Per Diem
      await instance.register(perDiemRoutes, {
        prefix: "/per-diem",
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
