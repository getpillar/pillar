import { lazy } from "react";
import { Route } from "react-router-dom";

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
const SubcontractorsPage = lazy(() =>
  import("@/features/subcontractors/pages/SubcontractorsPage").then((m) => ({
    default: m.SubcontractorsPage,
  })),
);
const SubcontractorDetailPage = lazy(() =>
  import("@/features/subcontractors/pages/SubcontractorDetailPage").then(
    (m) => ({ default: m.SubcontractorDetailPage }),
  ),
);

export const LaborRoutes = (
  <>
    <Route path="/capacity-planner" element={<CapacityPlannerPage />} />
    <Route path="/workers" element={<WorkersPage />} />
    <Route path="/workers/:id" element={<WorkerDetailPage />} />
    <Route path="/projects/:projectId/timecards" element={<TimecardsPage />} />
    <Route path="/subcontractors" element={<SubcontractorsPage />} />
    <Route path="/subcontractors/:id" element={<SubcontractorDetailPage />} />
  </>
);
