import { lazy } from "react";
import { Route } from "react-router-dom";

const DashboardPage = lazy(() =>
  import("@/features/dashboard/pages/DashboardPage").then((m) => ({
    default: m.DashboardPage,
  })),
);
const GlobalAnalyticsPage = lazy(() =>
  import("@/features/analytics/pages/GlobalAnalyticsPage").then((m) => ({
    default: m.GlobalAnalyticsPage,
  })),
);
const SubcontractorLeaderboardPage = lazy(() =>
  import("@/features/analytics/pages/SubcontractorLeaderboardPage").then(
    (m) => ({ default: m.SubcontractorLeaderboardPage }),
  ),
);
const EVMDashboardPage = lazy(() =>
  import("@/features/analytics/pages/EVMDashboardPage").then((m) => ({
    default: m.EVMDashboardPage,
  })),
);
const DailyReportsPage = lazy(() =>
  import("@/features/reports/pages/DailyReportsPage").then((m) => ({
    default: m.DailyReportsPage,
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
const OwnerReportsPage = lazy(() =>
  import("@/features/reports/pages/OwnerReportsPage").then((m) => ({
    default: m.OwnerReportsPage,
  })),
);
const ActivityTimelinePage = lazy(() =>
  import("@/features/activity/pages/ActivityTimelinePage").then((m) => ({
    default: m.ActivityTimelinePage,
  })),
);
const NotificationsPage = lazy(() =>
  import("@/features/notifications/pages/NotificationsPage").then((m) => ({
    default: m.NotificationsPage,
  })),
);
const TeamSettingsPage = lazy(() =>
  import("@/features/settings/pages/TeamSettingsPage").then((m) => ({
    default: m.TeamSettingsPage,
  })),
);
const ErpIntegrationPage = lazy(() =>
  import("@/features/settings/pages/ErpIntegrationPage").then((m) => ({
    default: m.ErpIntegrationPage,
  })),
);
const NotificationSettingsPage = lazy(() =>
  import("@/features/settings/pages/NotificationSettingsPage").then((m) => ({
    default: m.NotificationSettingsPage,
  })),
);
const SsoSettingsPage = lazy(() =>
  import("@/features/settings/pages/SsoSettingsPage").then((m) => ({
    default: m.SsoSettingsPage,
  })),
);

const DocumentBottlenecksPage = lazy(() =>
  import("@/features/documents/pages/DocumentBottlenecksPage").then((m) => ({
    default: m.DocumentBottlenecksPage,
  })),
);

export const CoreRoutes = (
  <>
    <Route path="/dashboard" element={<DashboardPage />} />
    <Route path="/budget-analytics" element={<GlobalAnalyticsPage />} />
    <Route
      path="/subcontractor-analytics"
      element={<SubcontractorLeaderboardPage />}
    />
    <Route path="/analytics/evm" element={<EVMDashboardPage />} />
    <Route path="/evm" element={<EVMDashboardPage />} />
    <Route path="/projects/:projectId/evm" element={<EVMDashboardPage />} />
    <Route
      path="/analytics/document-approvals"
      element={<DocumentBottlenecksPage />}
    />
    <Route
      path="/analytics/document-bottlenecks"
      element={<DocumentBottlenecksPage />}
    />
    <Route path="/daily-reports" element={<DailyReportsPage />} />
    <Route path="/projects/:projectId/reports" element={<DailyReportsPage />} />
    <Route
      path="/projects/:projectId/reports/progress"
      element={<ProgressReportsPage />}
    />
    <Route
      path="/projects/:projectId/weather-delays"
      element={<WeatherDelaysPage />}
    />
    <Route path="/owner-reports" element={<OwnerReportsPage />} />
    <Route
      path="/projects/:projectId/owner-reports"
      element={<OwnerReportsPage />}
    />
    <Route
      path="/projects/:projectId/reports/owner"
      element={<OwnerReportsPage />}
    />
    <Route path="/activity" element={<ActivityTimelinePage />} />
    <Route
      path="/projects/:projectId/activity"
      element={<ActivityTimelinePage />}
    />
    <Route path="/notifications" element={<NotificationsPage />} />
    <Route path="/settings" element={<NotificationSettingsPage />} />
    <Route
      path="/settings/notifications"
      element={<NotificationSettingsPage />}
    />
    <Route path="/settings/team" element={<TeamSettingsPage />} />
    <Route path="/settings/erp" element={<ErpIntegrationPage />} />
    <Route path="/settings/sso" element={<SsoSettingsPage />} />
  </>
);
