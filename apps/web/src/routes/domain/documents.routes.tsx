import { lazy } from "react";
import { Route } from "react-router-dom";

const DocumentsPage = lazy(() =>
  import("@/features/documents/pages/DocumentsPage").then((m) => ({
    default: m.DocumentsPage,
  })),
);
const DocumentVersionsPage = lazy(() =>
  import("@/features/documents/pages/DocumentVersionsPage").then((m) => ({
    default: m.DocumentVersionsPage,
  })),
);
const DocumentBottlenecksPage = lazy(() =>
  import("@/features/documents/pages/DocumentBottlenecksPage").then((m) => ({
    default: m.DocumentBottlenecksPage,
  })),
);
const BlueprintViewerPage = lazy(
  () => import("@/features/documents/pages/BlueprintViewerPage"),
);
const RevisionOverlayPage = lazy(
  () => import("@/features/documents/pages/RevisionOverlayPage"),
);
const PhotoGalleryPage = lazy(() =>
  import("@/features/documents/pages/PhotoGalleryPage").then((m) => ({
    default: m.PhotoGalleryPage,
  })),
);
const SubmittalsPage = lazy(() =>
  import("@/features/submittals/pages/SubmittalsPage").then((m) => ({
    default: m.SubmittalsPage,
  })),
);
const SubmittalDetailPage = lazy(() =>
  import("@/features/submittals/pages/SubmittalDetailPage").then((m) => ({
    default: m.SubmittalDetailPage,
  })),
);

export const DocumentRoutes = (
  <>
    <Route path="/documents" element={<DocumentsPage />} />
    <Route path="/projects/:projectId/documents" element={<DocumentsPage />} />
    <Route
      path="/documents/bottlenecks"
      element={<DocumentBottlenecksPage />}
    />
    <Route
      path="/projects/:projectId/document-bottlenecks"
      element={<DocumentBottlenecksPage />}
    />
    <Route
      path="/projects/:projectId/documents/bottlenecks"
      element={<DocumentBottlenecksPage />}
    />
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
    <Route path="/projects/:projectId/photos" element={<PhotoGalleryPage />} />
    <Route
      path="/projects/:projectId/submittals"
      element={<SubmittalsPage />}
    />
    <Route
      path="/projects/:projectId/submittals/:submittalId"
      element={<SubmittalDetailPage />}
    />
  </>
);
