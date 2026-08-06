import { lazy } from "react";
import { Route } from "react-router-dom";

const IntelligenceCardsPage = lazy(() =>
  import("@/features/pillar-ai/pages/IntelligenceCardsPage").then((m) => ({
    default: m.IntelligenceCardsPage,
  })),
);

const AIRunsPage = lazy(() =>
  import("@/features/pillar-ai/pages/AIRunsPage").then((m) => ({
    default: m.AIRunsPage,
  })),
);

const AICostDashboardPage = lazy(() =>
  import("@/features/pillar-ai/pages/AICostDashboardPage").then((m) => ({
    default: m.AICostDashboardPage,
  })),
);

export const PillarAIRoutes = (
  <>
    <Route path="/pillar-ai/cards" element={<IntelligenceCardsPage />} />
    <Route
      path="/projects/:projectId/pillar-ai"
      element={<IntelligenceCardsPage />}
    />
    <Route path="/pillar-ai/runs" element={<AIRunsPage />} />
    <Route path="/pillar-ai/costs" element={<AICostDashboardPage />} />
  </>
);
