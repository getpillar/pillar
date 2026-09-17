import { lazy } from "react";
import { Route } from "react-router-dom";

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
const ProjectTimelinePage = lazy(() =>
  import("@/features/projects/pages/ProjectTimelinePage").then((m) => ({
    default: m.ProjectTimelinePage,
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
const BimViewerPage = lazy(() =>
  import("@/features/bim/pages/BimViewerPage").then((m) => ({
    default: m.BimViewerPage,
  })),
);
const PropertyHierarchyPage = lazy(() =>
  import("@/features/properties").then((m) => ({
    default: m.PropertyHierarchyPage,
  })),
);
const AvailabilityMatrixPage = lazy(() =>
  import("@/features/properties").then((m) => ({
    default: m.AvailabilityMatrixPage,
  })),
);
const TasksPage = lazy(() =>
  import("@/features/tasks").then((m) => ({
    default: m.TasksPage,
  })),
);
const TaskDetailPage = lazy(() =>
  import("@/features/tasks").then((m) => ({
    default: m.TaskDetailPage,
  })),
);
const RiskRadarPage = lazy(() =>
  import("@/features/analytics/pages/RiskRadarPage").then((m) => ({
    default: m.RiskRadarPage,
  })),
);

export const ProjectRoutes = (
  <>
    <Route path="/projects" element={<ProjectsPage />} />
    <Route path="/projects/:id" element={<ProjectDetailPage />} />
    <Route path="/projects/:projectId/risk-radar" element={<RiskRadarPage />} />
    <Route
      path="/projects/:projectId/directory"
      element={<ProjectDirectoryPage />}
    />
    <Route
      path="/projects/:projectId/timeline"
      element={<ProjectTimelinePage />}
    />
    <Route path="/projects/:projectId/tasks" element={<TasksPage />} />
    <Route
      path="/projects/:projectId/tasks/:taskId"
      element={<TaskDetailPage />}
    />
    <Route path="/tasks" element={<TasksPage />} />
    <Route
      path="/projects/:projectId/meetings"
      element={<MeetingMinutesPage />}
    />
    <Route
      path="/projects/:projectId/meetings/:meetingId"
      element={<MeetingDetailPage />}
    />
    <Route path="/projects/:projectId/bim" element={<BimViewerPage />} />
    <Route path="/bim" element={<BimViewerPage />} />
    <Route
      path="/projects/:projectId/properties"
      element={<PropertyHierarchyPage />}
    />
    <Route path="/properties" element={<PropertyHierarchyPage />} />
    <Route
      path="/projects/:projectId/availability"
      element={<AvailabilityMatrixPage />}
    />
  </>
);
