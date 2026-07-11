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

export const DocumentRoutes = (
  <>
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
    <Route path="/projects/:projectId/photos" element={<PhotoGalleryPage />} />
    <Route
      path="/projects/:projectId/submittals"
      element={<SubmittalsPage />}
    />
  </>
);
