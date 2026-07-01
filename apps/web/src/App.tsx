import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { DashboardLayout } from "@/components/layouts/DashboardLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadingSpinner } from "@/components/ui";
import { authApi } from "@/lib/api";
import { Toaster } from "sonner";

// Lazy-loaded pages — each is split into its own chunk
const LandingPage = lazy(() =>
  import("@/features/landing/pages/LandingPage").then((m) => ({
    default: m.LandingPage,
  })),
);

const LoginPage = lazy(() =>
  import("@/features/auth/pages/LoginPage").then((m) => ({
    default: m.LoginPage,
  })),
);
const RegisterPage = lazy(() =>
  import("@/features/auth/pages/RegisterPage").then((m) => ({
    default: m.RegisterPage,
  })),
);
const InvitationAcceptPage = lazy(() =>
  import("@/features/auth/pages/InvitationAcceptPage").then((m) => ({
    default: m.InvitationAcceptPage,
  })),
);
const ClientPortalPage = lazy(() =>
  import("@/features/portals/pages/ClientPortalPage").then((m) => ({
    default: m.ClientPortalPage,
  })),
);
const DashboardPage = lazy(() =>
  import("@/features/dashboard/pages/DashboardPage").then((m) => ({
    default: m.DashboardPage,
  })),
);
const ProjectsPage = lazy(() =>
  import("@/features/projects/pages/ProjectsPage").then((m) => ({
    default: m.ProjectsPage,
  })),
);
const ProjectDetailPage = lazy(() =>
  import("@/features/projects/pages/ProjectDetailPage").then((m) => ({
    default: m.ProjectDetailPage,
  })),
);
const ProjectDirectoryPage = lazy(() =>
  import("@/features/projects/pages/ProjectDirectoryPage").then((m) => ({
    default: m.ProjectDirectoryPage,
  })),
);
const BudgetAnalyticsPage = lazy(() =>
  import("@/features/budget/pages/BudgetAnalyticsPage").then((m) => ({
    default: m.BudgetAnalyticsPage,
  })),
);
const GlobalAnalyticsPage = lazy(() =>
  import("@/features/analytics/pages/GlobalAnalyticsPage").then((m) => ({
    default: m.GlobalAnalyticsPage,
  })),
);

const SubcontractorLeaderboardPage = lazy(() =>
  import("@/features/analytics/pages/SubcontractorLeaderboardPage").then((m) => ({
    default: m.SubcontractorLeaderboardPage,
  })),
);
const SubcontractorsPage = lazy(() =>
  import("@/features/subcontractors/pages/SubcontractorsPage").then((m) => ({
    default: m.SubcontractorsPage,
  })),
);
const SubcontractorDetailPage = lazy(() =>
  import("@/features/subcontractors/pages/SubcontractorDetailPage").then((m) => ({
    default: m.SubcontractorDetailPage,
  })),
);
const DailyReportsPage = lazy(() =>
  import("@/features/reports/pages/DailyReportsPage").then((m) => ({
    default: m.DailyReportsPage,
  })),
);
const PermitsPage = lazy(() =>
  import("@/features/permits/pages/PermitsPage").then((m) => ({
    default: m.PermitsPage,
  })),
);
const PhotoGalleryPage = lazy(() =>
  import("@/features/documents/pages/PhotoGalleryPage").then((m) => ({
    default: m.PhotoGalleryPage,
  })),
);
const RFIPage = lazy(() =>
  import("@/features/rfis/pages/RFIPage").then((m) => ({
    default: m.RFIPage,
  })),
);
const RfiSettingsPage = lazy(() =>
  import("@/features/rfis/pages/RfiSettingsPage").then((m) => ({
    default: m.RfiSettingsPage,
  })),
);
const RFIDetailPage = lazy(() =>
  import("@/features/rfis/pages/RFIDetailPage").then((m) => ({
    default: m.RFIDetailPage,
  })),
);
const EquipmentPage = lazy(() =>
  import("@/features/equipment/pages/EquipmentPage").then((m) => ({
    default: m.EquipmentPage,
  })),
);
const EquipmentDetailPage = lazy(() =>
  import("@/features/equipment/pages/EquipmentDetailPage").then((m) => ({
    default: m.EquipmentDetailPage,
  })),
);
const FuelMileagePage = lazy(() =>
  import("@/features/equipment/pages/FuelMileagePage").then((m) => ({
    default: m.FuelMileagePage,
  })),
);
const ExpensesPage = lazy(() =>
  import("@/features/budget/pages/ExpensesPage").then((m) => ({
    default: m.ExpensesPage,
  })),
);
const DocumentsPage = lazy(() =>
  import("@/features/documents/pages/DocumentsPage").then((m) => ({
    default: m.DocumentsPage,
  })),
);
const ActivityTimelinePage = lazy(() =>
  import("@/features/activity/pages/ActivityTimelinePage").then((m) => ({
    default: m.ActivityTimelinePage,
  })),
);
const TeamSettingsPage = lazy(() =>
  import("@/features/settings/pages/TeamSettingsPage").then((m) => ({
    default: m.TeamSettingsPage,
  })),
);
const ProjectTimelinePage = lazy(() =>
  import("@/features/projects/pages/ProjectTimelinePage").then((m) => ({
    default: m.ProjectTimelinePage,
  })),
);
const NotificationsPage = lazy(() =>
  import("@/features/notifications/pages/NotificationsPage").then((m) => ({
    default: m.NotificationsPage,
  })),
);
const InspectionsPage = lazy(() =>
  import("@/features/field-ops/pages/InspectionsPage").then((m) => ({
    default: m.InspectionsPage,
  })),
);
const PunchListPage = lazy(() =>
  import("@/features/field-ops/pages/PunchListPage").then((m) => ({
    default: m.PunchListPage,
  })),
);
const SafetyIncidentsPage = lazy(() =>
  import("@/features/field-ops/pages/SafetyIncidentsPage").then((m) => ({
    default: m.SafetyIncidentsPage,
  })),
);
const UtilityLocatesPage = lazy(() =>
  import("@/features/field-ops/pages/UtilityLocatesPage").then((m) => ({
    default: m.UtilityLocatesPage,
  })),
);
const SiteLogisticsPage = lazy(() =>
  import("@/features/field-ops/pages/SiteLogisticsPage").then((m) => ({
    default: m.SiteLogisticsPage,
  })),
);
const ResourceCalendarPage = lazy(() =>
  import("@/features/field-ops/pages/ResourceCalendarPage").then((m) => ({
    default: m.ResourceCalendarPage,
  })),
);
const ToolCribPage = lazy(() =>
  import("@/features/field-ops/pages/ToolCribPage").then((m) => ({
    default: m.ToolCribPage,
  })),
);
const WasteManagementPage = lazy(() =>
  import("@/features/field-ops/pages/WasteManagementPage").then((m) => ({
    default: m.WasteManagementPage,
  })),
);
const FipChecklistsPage = lazy(() =>
  import("@/features/field-ops/pages/FipChecklistsPage").then((m) => ({
    default: m.FipChecklistsPage,
  })),
);
const ConcretePoursPage = lazy(() =>
  import("@/features/field-ops/pages/ConcretePoursPage").then((m) => ({
    default: m.ConcretePoursPage,
  })),
);
const InventoryPage = lazy(() =>
  import("@/features/inventory/pages/InventoryPage").then((m) => ({
    default: m.InventoryPage,
  })),
);
const MaterialDetailPage = lazy(() =>
  import("@/features/inventory/pages/MaterialDetailPage").then((m) => ({
    default: m.MaterialDetailPage,
  })),
);
const ChangeOrdersPage = lazy(() =>
  import("@/features/change-orders/pages/ChangeOrdersPage").then((m) => ({
    default: m.ChangeOrdersPage,
  })),
);
const WorkersPage = lazy(() =>
  import("@/features/labor/pages/WorkersPage").then((m) => ({
    default: m.WorkersPage,
  })),
);
const WorkerDetailPage = lazy(() =>
  import("@/features/labor/pages/WorkerDetailPage").then((m) => ({
    default: m.WorkerDetailPage,
  })),
);
const CapacityPlannerPage = lazy(() =>
  import("@/features/labor/pages/CapacityPlannerPage").then((m) => ({
    default: m.CapacityPlannerPage,
  })),
);
const TimecardsPage = lazy(() =>
  import("@/features/labor/pages/TimecardsPage").then((m) => ({
    default: m.TimecardsPage,
  })),
);
const ProgressReportsPage = lazy(() =>
  import("@/features/reports/pages/ProgressReportsPage").then((m) => ({
    default: m.ProgressReportsPage,
  })),
);
const WeatherDelaysPage = lazy(() =>
  import("@/features/reports/pages/WeatherDelaysPage").then((m) => ({
    default: m.WeatherDelaysPage,
  })),
);
const MeetingMinutesPage = lazy(() =>
  import("@/features/projects/pages/MeetingMinutesPage").then((m) => ({
    default: m.MeetingMinutesPage,
  })),
);
const MeetingDetailPage = lazy(() =>
  import("@/features/projects/pages/MeetingDetailPage").then((m) => ({
    default: m.MeetingDetailPage,
  })),
);
const SubcontractorPortalPage = lazy(() =>
  import("@/features/subcontractors/pages/SubcontractorPortalPage").then(
    (m) => ({
      default: m.SubcontractorPortalPage,
    }),
  ),
);
const SubmittalsPage = lazy(() =>
  import("@/features/submittals/pages/SubmittalsPage").then((m) => ({
    default: m.SubmittalsPage,
  })),
);
const LienWaiversPage = lazy(() =>
  import("@/features/projects/pages/LienWaiversPage").then((m) => ({
    default: m.LienWaiversPage,
  })),
);
const DocumentVersionsPage = lazy(() =>
  import("@/features/documents/pages/DocumentVersionsPage").then((m) => ({
    default: m.DocumentVersionsPage,
  })),
);
const BlueprintViewerPage = lazy(
  () => import("@/features/documents/pages/BlueprintViewerPage"),
);
const RevisionOverlayPage = lazy(
  () => import("@/features/documents/pages/RevisionOverlayPage"),
);
const VendorsPage = lazy(() =>
  import("@/features/procurement/pages/VendorsPage").then((m) => ({
    default: m.VendorsPage,
  })),
);
const VendorRiskPage = lazy(() =>
  import("@/features/procurement/pages/VendorRiskPage").then((m) => ({
    default: m.VendorRiskPage,
  })),
);
const VendorProfilePage = lazy(() =>
  import("@/features/procurement/pages/VendorProfilePage").then((m) => ({
    default: m.VendorProfilePage,
  })),
);
const PurchaseOrdersPage = lazy(() =>
  import("@/features/procurement/pages/PurchaseOrdersPage").then((m) => ({
    default: m.PurchaseOrdersPage,
  })),
);
const BidPackagesPage = lazy(() =>
  import("@/features/procurement/pages/BidPackagesPage").then((m) => ({
    default: m.BidPackagesPage,
  })),
);
const BidLevelingMatrixPage = lazy(() =>
  import("@/features/procurement/pages/BidLevelingMatrixPage").then((m) => ({
    default: m.BidLevelingMatrixPage,
  })),
);

const PurchaseOrderDetailPage = lazy(() =>
  import("@/features/procurement/pages/PurchaseOrderDetailPage").then((m) => ({
    default: m.PurchaseOrderDetailPage,
  })),
);
const BimViewerPage = lazy(() =>
  import("@/features/bim/pages/BimViewerPage").then((m) => ({
    default: m.BimViewerPage,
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
const ErpIntegrationPage = lazy(() =>
  import("@/features/settings/pages/ErpIntegrationPage").then((m) => ({
    default: m.ErpIntegrationPage,
  })),
);
const RetainagePage = lazy(() =>
  import("./features/finance/pages/RetainagePage").then((m) => ({
    default: m.RetainagePage,
  })),
);
const PaymentApplicationsPage = lazy(() =>
  import("./features/finance/pages/PaymentApplicationsPage").then((m) => ({
    default: m.PaymentApplicationsPage,
  })),
);
const CheckRunsPage = lazy(() =>
  import("./features/finance/pages/CheckRunsPage").then((m) => ({
    default: m.CheckRunsPage,
  })),
);
const PerDiemPage = lazy(() =>
  import("./features/finance/pages/PerDiemPage").then((m) => ({
    default: m.PerDiemPage,
  })),
);

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) return <LoadingSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AuthBootstrap() {
  const {
    accessToken,
    user,
    currentTenantId,
    restoreAuth,
    setLoading,
    logout,
  } = useAuthStore();

  useEffect(() => {
    let cancelled = false;

    if (!accessToken || user) {
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);

    authApi
      .me()
      .then((response) => {
        if (cancelled) return;

        const profile = response.data.data;
        const tenantId =
          profile.memberships?.find(
            (m: { tenantId: string }) => m.tenantId === currentTenantId,
          )?.tenantId ??
          profile.memberships?.[0]?.tenantId ??
          null;
        restoreAuth(profile, tenantId);
      })
      .catch(() => {
        if (cancelled) return;
        logout();
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, currentTenantId, logout, restoreAuth, setLoading, user]);

  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthBootstrap />
      <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/invite/:token" element={<InvitationAcceptPage />} />
          <Route path="/client/:token" element={<ClientPortalPage />} />
          <Route path="/sub-portal" element={<SubcontractorPortalPage />} />

          {/* Protected Routes */}
          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />

            {/* Projects */}
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:id" element={<ProjectDetailPage />} />
            <Route
              path="/projects/:projectId/directory"
              element={<ProjectDirectoryPage />}
            />

            {/* Budget Analytics */}
            <Route
              path="/projects/:projectId/budget"
              element={<BudgetAnalyticsPage />}
            />

            {/* Daily Reports */}
            <Route
              path="/projects/:projectId/reports"
              element={<DailyReportsPage />}
            />

            {/* Subcontractor Management */}
            <Route path="/subcontractors" element={<SubcontractorsPage />} />
            <Route path="/subcontractors/:id" element={<SubcontractorDetailPage />} />

            {/* Top-level Analytics */}
            <Route path="/budget-analytics" element={<GlobalAnalyticsPage />} />
            <Route path="/subcontractor-analytics" element={<SubcontractorLeaderboardPage />} />

            {/* Top-level Daily Reports (shows all, no project scope) */}
            <Route path="/daily-reports" element={<DailyReportsPage />} />

            {/* Permit Tracker */}
            <Route
              path="/projects/:projectId/permits"
              element={<PermitsPage />}
            />

            {/* Photo Documentation */}
            <Route
              path="/projects/:projectId/photos"
              element={<PhotoGalleryPage />}
            />

            {/* Request for Information */}
            <Route path="/projects/:projectId/rfis" element={<RFIPage />} />
            <Route path="/projects/:projectId/rfis/settings" element={<RfiSettingsPage />} />
            <Route
              path="/projects/:projectId/rfis/:rfiId"
              element={<RFIDetailPage />}
            />

            {/* Equipment & Assets */}
            <Route path="/equipment" element={<EquipmentPage />} />
            <Route path="/equipment/:id" element={<EquipmentDetailPage />} />
            <Route
              path="/equipment/:equipmentId/fuel-mileage"
              element={<FuelMileagePage />}
            />
            <Route
              path="/projects/:projectId/fuel-mileage"
              element={<FuelMileagePage />}
            />

            {/* Expenses & Financials */}
            <Route path="/expenses" element={<ExpensesPage />} />

            {/* Document Management */}
            <Route path="/documents" element={<DocumentsPage />} />
            <Route
              path="/projects/:projectId/document-versions"
              element={<DocumentVersionsPage />}
            />
            <Route
              path="/projects/:projectId/blueprints"
              element={<BlueprintViewerPage />}
            />
            <Route
              path="/projects/:projectId/revision-overlay"
              element={<RevisionOverlayPage />}
            />
            <Route
              path="/projects/:projectId/submittals"
              element={<SubmittalsPage />}
            />

            {/* Activity Timeline */}
            <Route path="/activity" element={<ActivityTimelinePage />} />
            <Route
              path="/projects/:projectId/activity"
              element={<ActivityTimelinePage />}
            />

            {/* Notifications */}
            <Route path="/notifications" element={<NotificationsPage />} />

            {/* Team Settings */}
            <Route path="/settings/team" element={<TeamSettingsPage />} />

            {/* Project Timeline/Gantt */}
            <Route
              path="/projects/:projectId/timeline"
              element={<ProjectTimelinePage />}
            />

            {/* Inspections */}
            <Route
              path="/projects/:projectId/inspections"
              element={<InspectionsPage />}
            />

            {/* Punch List */}
            <Route
              path="/projects/:projectId/punch-list"
              element={<PunchListPage />}
            />

            {/* Safety Incidents */}
            <Route path="/safety-incidents" element={<SafetyIncidentsPage />} />
            <Route
              path="/projects/:projectId/safety-incidents"
              element={<SafetyIncidentsPage />}
            />

            {/* Compliance & Safety Programs */}
            <Route path="/compliance" element={<ComplianceDashboardPage />} />
            <Route
              path="/safety-intelligence"
              element={<SafetyIntelligencePage />}
            />
            <Route path="/settings/erp" element={<ErpIntegrationPage />} />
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

            {/* Utility Locates */}
            <Route
              path="/projects/:projectId/utility-locates"
              element={<UtilityLocatesPage />}
            />

            {/* Site Logistics */}
            <Route
              path="/projects/:projectId/site-logistics"
              element={<SiteLogisticsPage />}
            />

            {/* Resource Calendar */}
            <Route
              path="/projects/:projectId/resource-calendar"
              element={<ResourceCalendarPage />}
            />

            {/* Labor & Resources */}
            <Route path="/capacity-planner" element={<CapacityPlannerPage />} />
            <Route path="/workers" element={<WorkersPage />} />
            <Route path="/workers/:id" element={<WorkerDetailPage />} />
            <Route
              path="/projects/:projectId/timecards"
              element={<TimecardsPage />}
            />

            {/* Tool Crib & Key Management */}
            <Route
              path="/projects/:projectId/tool-crib"
              element={<ToolCribPage />}
            />

            {/* Inventory & Material Tracking */}
            <Route
              path="/projects/:projectId/inventory"
              element={<InventoryPage />}
            />
            <Route
              path="/projects/:projectId/inventory/:materialId"
              element={<MaterialDetailPage />}
            />

            {/* Waste Management & Dumpster Tracking */}
            <Route
              path="/projects/:projectId/waste-management"
              element={<WasteManagementPage />}
            />

            {/* First-In-Place (FIP) Checklists */}
            <Route
              path="/projects/:projectId/fip-checklists"
              element={<FipChecklistsPage />}
            />

            {/* Concrete Pours */}
            <Route
              path="/projects/:projectId/concrete-pours"
              element={<ConcretePoursPage />}
            />

            {/* Change Orders */}
            <Route
              path="/projects/:projectId/change-orders"
              element={<ChangeOrdersPage />}
            />

            {/* Progress Reports */}
            <Route
              path="/projects/:projectId/reports/progress"
              element={<ProgressReportsPage />}
            />

            {/* Weather Delays */}
            <Route
              path="/projects/:projectId/weather-delays"
              element={<WeatherDelaysPage />}
            />

            {/* Meeting Minutes */}
            <Route
              path="/projects/:projectId/meetings"
              element={<MeetingMinutesPage />}
            />
            <Route
              path="/projects/:projectId/meetings/:meetingId"
              element={<MeetingDetailPage />}
            />

            {/* Procurement */}
            <Route path="/vendors" element={<VendorsPage />} />
            <Route path="/vendor-risk" element={<VendorRiskPage />} />
            <Route
              path="/vendor-risk/:vendorId"
              element={<VendorProfilePage />}
            />
            <Route
              path="/projects/:projectId/purchase-orders"
              element={<PurchaseOrdersPage />}
            />
            <Route
              path="/projects/:projectId/purchase-orders/:purchaseOrderId"
              element={<PurchaseOrderDetailPage />}
            />
            <Route
              path="/projects/:projectId/procurement/bid-packages"
              element={<BidPackagesPage />}
            />
            <Route
              path="/projects/:projectId/procurement/bid-packages/:id/leveling"
              element={<BidLevelingMatrixPage />}
            />

            {/* Finance */}
            <Route path="finance/check-runs" element={<CheckRunsPage />} />
            <Route path="finance/retainage" element={<RetainagePage />} />
            <Route path="finance/per-diem" element={<PerDiemPage />} />
            <Route path="projects/:projectId/payment-applications" element={<PaymentApplicationsPage />} />
            <Route path="projects/:projectId/lien-waivers" element={<LienWaiversPage />} />
            <Route
              path="projects/:projectId/per-diem"
              element={<PerDiemPage />}
            />
            <Route
              path="/projects/:projectId/retainage"
              element={<RetainagePage />}
            />

            {/* Settings */}
            {/* BIM Viewer */}
            <Route
              path="/projects/:projectId/bim"
              element={<BimViewerPage />}
            />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
      <Toaster theme="dark" position="bottom-right" />
    </ErrorBoundary>
  );
}
