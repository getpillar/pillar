import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import sensible from "@fastify/sensible";
import rateLimit from "@fastify/rate-limit";

import { prisma } from "@buildtrack/database";
// ── Module Imports (domain-grouped) ──────────────────────────────────────────
import { authRoutes } from "./modules/auth/auth.routes.js";
import { projectRoutes } from "./modules/projects/project.routes.js";
import { projectUpdateRoutes } from "./modules/projects/project-updates.routes.js";
import { timelineRoutes } from "./modules/projects/timeline.routes.js";
import { directoryRoutes } from "./modules/projects/directory.routes.js";
import { meetingMinutesRoutes } from "./modules/projects/meeting-minutes.routes.js";
import { activityRoutes } from "./modules/projects/activity.routes.js";
import { budgetRoutes } from "./modules/budget/budget.routes.js";
import { expenseRoutes } from "./modules/budget/expense.routes.js";
import { taskRoutes } from "./modules/tasks/task.routes.js";
import { dailyReportRoutes } from "./modules/reports/daily-report.routes.js";
import { progressReportRoutes } from "./modules/reports/progress-report.routes.js";
import { weatherDelayRoutes } from "./modules/reports/weather-delay.routes.js";
import { inspectionRoutes } from "./modules/field-ops/inspection.routes.js";
import { punchListRoutes } from "./modules/field-ops/punch-list.routes.js";
import { safetyIncidentRoutes } from "./modules/field-ops/safety-incident.routes.js";
import { utilityLocateRoutes } from "./modules/field-ops/utility-locate.routes.js";
import { siteLogisticsRoutes } from "./modules/field-ops/site-logistics.routes.js";
import { resourceBookingRoutes } from "./modules/field-ops/resource-booking.routes.js";
import { toolCribRoutes } from "./modules/field-ops/tool-crib.routes.js";
import { wasteManagementRoutes } from "./modules/field-ops/waste-management.routes.js";
import { fipChecklistRoutes } from "./modules/field-ops/fip-checklist.routes.js";
import { rfiRoutes } from "./modules/rfis/rfi.routes.js";
import { changeOrderRoutes } from "./modules/change-orders/change-order.routes.js";
import { subcontractorRoutes } from "./modules/subcontractors/subcontractor.routes.js";
import { subcontractorPortalRoutes } from "./modules/subcontractors/subcontractor-portal.routes.js";
import { equipmentRoutes } from "./modules/equipment/equipment.routes.js";
import { documentRoutes } from "./modules/documents/document.routes.js";
import { documentVersionRoutes } from "./modules/documents/document-version.routes.js";
import { photoRoutes } from "./modules/documents/photo.routes.js";
import { submittalRoutes } from "./modules/submittals/submittal.routes.js";
import { blueprintRoutes } from "./modules/documents/blueprint.routes.js";
import { revisionOverlayRoutes } from "./modules/documents/revision-overlay.routes.js";
import { purchaseOrderRoutes } from "./modules/procurement/purchase-order.routes.js";
import { vendorRoutes } from "./modules/procurement/vendor.routes.js";
import { workerRoutes } from "./modules/labor/worker.routes.js";
import { shiftRoutes } from "./modules/labor/shift.routes.js";
import { capacityRoutes } from "./modules/labor/capacity.routes.js";
import { timecardRoutes } from "./modules/labor/timecard.routes.js";
import { materialRoutes } from "./modules/inventory/material.routes.js";
import { vendorRiskRoutes } from "./modules/procurement/vendor-risk.routes.js";
import { fuelLogRoutes } from "./modules/equipment/fuel-log.routes.js";
import { mileageLogRoutes } from "./modules/equipment/mileage-log.routes.js";
import { permitRoutes } from "./modules/permits/permit.routes.js";
import bimRoutes from "./modules/bim/bim.routes.js";
import { notificationRoutes } from "./modules/notifications/notification.routes.js";
import { invitationRoutes } from "./modules/invitations/invitation.routes.js";
import { analyticsRoutes } from "./modules/analytics/analytics.routes.js";
import { clientPortalRoutes } from "./modules/portals/client-portal.routes.js";
import retainageRoutes from "./modules/finance/retainage.routes.js";
import { checkRunRoutes } from "./modules/finance/check-run.routes.js";
import { perDiemRoutes } from "./modules/finance/per-diem.routes.js";
import { insuranceCertificateRoutes } from "./modules/compliance/insurance-certificate.routes.js";
import { toolBoxTalkRoutes } from "./modules/compliance/tool-box-talk.routes.js";
import { workerCertificationRoutes } from "./modules/compliance/worker-certification.routes.js";
import { complianceDashboardRoutes } from "./modules/compliance/compliance-dashboard.routes.js";
import { safetyIntelligenceRoutes } from "./modules/compliance/safety-intelligence.routes.js";
import { erpConnectionRoutes } from "./modules/erp/erp-connection.routes.js";
import { erpWebhookRoutes } from "./modules/erp/erp-webhook.routes.js";
import { tenantPlugin } from "./plugins/tenant.plugin.js";
import { errorHandler } from "./plugins/error.plugin.js";
import { authGuardPlugin } from "./plugins/auth-guard.plugin.js";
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
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Register plugins
  await app.register(helmet);
  await app.register(cors, {
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    credentials: true,
  });
  await app.register(sensible);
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

  // Decorate with prisma
  app.decorate("prisma", prisma);

  // Health check
  app.get("/health", async () => ({
    status: "ok",
    timestamp: new Date().toISOString(),
  }));

  // ====================
  // PUBLIC ROUTES (no auth required)
  // ====================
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

  // ====================
  // PROTECTED ROUTES (auth guard applied to all)
  // ====================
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

      // Documents & Submittals
      await instance.register(documentRoutes, { prefix: "/documents" });
      await instance.register(documentVersionRoutes, { prefix: "/document-versions" });
      await instance.register(submittalRoutes, { prefix: "/submittals" });
      await instance.register(blueprintRoutes, { prefix: "/blueprints" });
      await instance.register(revisionOverlayRoutes, { prefix: "/revision-overlay" });
      await instance.register(purchaseOrderRoutes, { prefix: "/purchase-orders" });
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

      // ERP Connections
      await instance.register(erpConnectionRoutes, {
        prefix: "/erp-connections",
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
  }
}
