import { lazy } from "react";
import { Route } from "react-router-dom";

const RFIPage = lazy(() =>
  import("@/features/rfis/pages/RFIPage").then((m) => ({ default: m.RFIPage })),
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

export const RfiRoutes = (
  <>
    <Route path="/projects/:projectId/rfis" element={<RFIPage />} />
    <Route
      path="/projects/:projectId/rfis/settings"
      element={<RfiSettingsPage />}
    />
    <Route
      path="/projects/:projectId/rfis/:rfiId"
      element={<RFIDetailPage />}
    />
  </>
);
