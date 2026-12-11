import { FastifyInstance } from "fastify";
import { auditRoutes } from "@/modules/audit/index.js";
import { dlqRoutes } from "@/modules/queues/index.js";
import { intelligenceCardRoutes } from "@/modules/pillar-ai/index.js";
import { analyticsRoutes, evmRoutes } from "@/modules/analytics/index.js";
import { authRoutes } from "@/modules/auth/index.js";
import {
  ssoAdminRoutes,
  ssoPublicRoutes,
  scimRoutes,
} from "@/modules/sso/index.js";
import {
  billingRoutes,
  billingWebhookRoutes,
} from "@/modules/billing/index.js";
import { bimRoutes } from "@/modules/bim/index.js";
import {
  budgetRoutes,
  expenseRoutes,
  budgetAnomalyRoutes,
} from "@/modules/budget/index.js";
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
  documentApprovalBottleneckRoutes,
  storageRoutes,
} from "@/modules/documents/index.js";
import {
  equipmentRoutes,
  fuelLogRoutes,
  mileageLogRoutes,
  equipmentUtilizationRoutes,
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
  financeRoutes,
  paymentApplicationRoutes,
  perDiemRoutes,
  retainageRoutes,
} from "@/modules/finance/index.js";
import { materialRoutes } from "@/modules/inventory/index.js";
import { invitationRoutes, memberRoutes } from "@/modules/invitations/index.js";
import {
  capacityRoutes,
  shiftRoutes,
  timecardRoutes,
  workerRoutes,
} from "@/modules/labor/index.js";
import {
  emailWebhookRoutes,
  notificationRoutes,
} from "@/modules/notifications/index.js";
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
import { rfiRoutes, rfiCycleTimeRoutes } from "@/modules/rfis/index.js";
import { searchRoutes } from "@/modules/search/index.js";
import {
  subcontractorPortalRoutes,
  subcontractorRoutes,
} from "@/modules/subcontractors/index.js";
import { submittalRoutes } from "@/modules/submittals/index.js";
import { taskRoutes } from "@/modules/tasks/index.js";
import { authGuardPlugin } from "@/plugins/index.js";

export async function registerV1Routes(app: FastifyInstance) {
  // PUBLIC ROUTES (no auth required)
  await app.register(authRoutes, { prefix: "/auth" });

  // Invitations & client portal have mixed public/private routes
  // — they handle auth per-route internally
  await app.register(invitationRoutes, { prefix: "/invitations" });
  await app.register(clientPortalRoutes, { prefix: "/client" });
  await app.register(customerAuthRoutes, { prefix: "/customer/auth" });
  await app.register(customerPortalRoutes, { prefix: "/customer" });

  await app.register(subcontractorPortalRoutes, {
    prefix: "/sub-portal",
  });

  // ERP Webhooks (no auth required)
  await app.register(erpWebhookRoutes, { prefix: "/erp/webhooks" });

  // Stripe Webhooks (no auth required)
  await app.register(billingWebhookRoutes, { prefix: "/billing" });

  // Email Bounce/Complaint Webhooks (no auth required; HMAC-signed)
  await app.register(emailWebhookRoutes, { prefix: "/email" });

  // Storage Routes (Local file driver download and upload endpoints - GAP-02)
  await app.register(storageRoutes, { prefix: "/storage" });

  // Enterprise SSO Public Endpoints (Discovery, OIDC, SAML 2.0, One-Time Exchange)
  await app.register(ssoPublicRoutes, { prefix: "/sso" });

  // SCIM 2.0 Directory Provisioning (Bearer token authenticated per tenant)
  await app.register(scimRoutes, { prefix: "/scim/v2" });

  // PROTECTED ROUTES (auth guard applied to all)
  await app.register(
    async function protectedRoutes(instance) {
      await instance.register(authGuardPlugin);

      // Core
      await instance.register(memberRoutes, { prefix: "/members" });
      await instance.register(projectRoutes, { prefix: "/projects" });
      await instance.register(propertyRoutes);
      await instance.register(crmRoutes, { prefix: "/crm" });
      await instance.register(taskRoutes, { prefix: "/tasks" });

      // Budget & Expenses
      await instance.register(budgetRoutes, { prefix: "/budget" });
      await instance.register(budgetAnomalyRoutes, { prefix: "/budget" });
      await instance.register(expenseRoutes, { prefix: "/expenses" });

      // Billing & Subscriptions
      await instance.register(billingRoutes, { prefix: "/billing" });

      // Enterprise SSO & SCIM Administration (Entitlement-gated: "sso")
      await instance.register(ssoAdminRoutes, { prefix: "/sso/admin" });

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

      // RFI (Request for Information) & Cycle Time Intelligence
      await instance.register(rfiRoutes, { prefix: "/rfis" });
      await instance.register(rfiCycleTimeRoutes, { prefix: "/rfis" });

      // Equipment/Asset Tracking & Utilization
      await instance.register(equipmentRoutes, { prefix: "/equipment" });
      await instance.register(equipmentUtilizationRoutes, {
        prefix: "/equipment",
      });

      // Notifications & Communication
      await instance.register(notificationRoutes, {
        prefix: "/notifications",
      });
      await instance.register(projectUpdateRoutes);

      // Analytics & EVM Engine
      await instance.register(analyticsRoutes, { prefix: "/analytics" });
      await instance.register(evmRoutes, { prefix: "/analytics" });

      // Global Search
      await instance.register(searchRoutes, { prefix: "/search" });

      // Documents & Submittals
      await instance.register(documentRoutes, { prefix: "/documents" });
      await instance.register(documentApprovalBottleneckRoutes, {
        prefix: "/documents",
      });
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

      // Compliance Tracking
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

      // Financial Compliance
      await instance.register(financeRoutes, { prefix: "/finance" });

      // Reports (Daily, Owner, Progress, Weather)
      await instance.register(dailyReportRoutes, {
        prefix: "/daily-reports",
      });
      await instance.register(ownerReportRoutes, { prefix: "/reports" });
      await instance.register(progressReportRoutes, {
        prefix: "/reports",
      });
      await instance.register(weatherDelayRoutes, {
        prefix: "/weather-delays",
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

      // PillarAI Intelligence Cards
      await instance.register(intelligenceCardRoutes, {
        prefix: "/pillar-ai",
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

      // Project Directory
      await instance.register(directoryRoutes, {
        prefix: "/directory",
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

      // System Audit Logs
      await instance.register(auditRoutes, {
        prefix: "/audit-logs",
      });

      // BullMQ Dead-Letter Queue (DLQ) Inspection & Replay
      await instance.register(dlqRoutes, {
        prefix: "/queues",
      });
    },
    { prefix: "/" }, // This prefix will be relative to wherever registerV1Routes is mounted
  );
}
