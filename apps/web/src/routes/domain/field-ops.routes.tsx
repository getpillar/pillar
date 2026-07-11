import { lazy } from "react";
import { Route } from "react-router-dom";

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
const PermitsPage = lazy(() =>
  import("@/features/permits/pages/PermitsPage").then((m) => ({
    default: m.PermitsPage,
  })),
);

export const FieldOpsRoutes = (
  <>
    <Route
      path="/projects/:projectId/inspections"
      element={<InspectionsPage />}
    />
    <Route path="/projects/:projectId/punch-list" element={<PunchListPage />} />
    <Route path="/safety-incidents" element={<SafetyIncidentsPage />} />
    <Route
      path="/projects/:projectId/safety-incidents"
      element={<SafetyIncidentsPage />}
    />
    <Route
      path="/projects/:projectId/utility-locates"
      element={<UtilityLocatesPage />}
    />
    <Route
      path="/projects/:projectId/site-logistics"
      element={<SiteLogisticsPage />}
    />
    <Route
      path="/projects/:projectId/resource-calendar"
      element={<ResourceCalendarPage />}
    />
    <Route path="/projects/:projectId/tool-crib" element={<ToolCribPage />} />
    <Route
      path="/projects/:projectId/waste-management"
      element={<WasteManagementPage />}
    />
    <Route
      path="/projects/:projectId/fip-checklists"
      element={<FipChecklistsPage />}
    />
    <Route
      path="/projects/:projectId/concrete-pours"
      element={<ConcretePoursPage />}
    />
    <Route path="/projects/:projectId/inventory" element={<InventoryPage />} />
    <Route
      path="/projects/:projectId/inventory/:materialId"
      element={<MaterialDetailPage />}
    />
    <Route path="/projects/:projectId/permits" element={<PermitsPage />} />
  </>
);
