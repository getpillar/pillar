import { lazy } from "react";
import { Route } from "react-router-dom";

const ComplianceDashboardPage = lazy(() =>
  import("@/features/compliance/pages/ComplianceDashboardPage").then((m) => ({
    default: m.ComplianceDashboardPage,
  })),
);
const SafetyIntelligencePage = lazy(() =>
  import("@/features/compliance/pages/SafetyIntelligencePage").then((m) => ({
    default: m.SafetyIntelligencePage,
  })),
);
const WorkerCertificationsPage = lazy(() =>
  import("@/features/compliance/pages/WorkerCertificationsPage").then((m) => ({
    default: m.WorkerCertificationsPage,
  })),
);
const InsuranceCertificatesPage = lazy(() =>
  import("@/features/compliance/pages/InsuranceCertificatesPage").then((m) => ({
    default: m.InsuranceCertificatesPage,
  })),
);
const ToolBoxTalksPage = lazy(() =>
  import("@/features/compliance/pages/ToolBoxTalksPage").then((m) => ({
    default: m.ToolBoxTalksPage,
  })),
);
const AuditLogsPage = lazy(() =>
  import("@/features/compliance/pages/AuditLogsPage").then((m) => ({
    default: m.AuditLogsPage,
  })),
);

export const ComplianceRoutes = (
  <>
    <Route path="/compliance" element={<ComplianceDashboardPage />} />
    <Route path="/audit-logs" element={<AuditLogsPage />} />
    <Route path="/safety-intelligence" element={<SafetyIntelligencePage />} />
    <Route
      path="/projects/:projectId/safety-intelligence"
      element={<SafetyIntelligencePage />}
    />
    <Route
      path="/worker-certifications"
      element={<WorkerCertificationsPage />}
    />
    <Route
      path="/insurance-certificates"
      element={<InsuranceCertificatesPage />}
    />
    <Route
      path="/projects/:projectId/insurance-certificates"
      element={<InsuranceCertificatesPage />}
    />
    <Route
      path="/projects/:projectId/tool-box-talks"
      element={<ToolBoxTalksPage />}
    />
  </>
);
