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

export const ProjectRoutes = (
  <>
    <Route path="/projects" element={<ProjectsPage />} />
    <Route path="/projects/:id" element={<ProjectDetailPage />} />
    <Route
      path="/projects/:projectId/directory"
      element={<ProjectDirectoryPage />}
    />
    <Route
      path="/projects/:projectId/timeline"
      element={<ProjectTimelinePage />}
    />
    <Route
      path="/projects/:projectId/meetings"
      element={<MeetingMinutesPage />}
    />
    <Route
      path="/projects/:projectId/meetings/:meetingId"
      element={<MeetingDetailPage />}
    />
    <Route path="/projects/:projectId/bim" element={<BimViewerPage />} />
  </>
);
