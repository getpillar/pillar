import { ReactNode } from "react";
import { Navigate, Route } from "react-router-dom";
import { useAuthStore } from "@/features/auth";
import { DashboardLayout } from "@/components/layouts/DashboardLayout";
import { LoadingSpinner } from "@/components/ui";

import { CoreRoutes } from "@/routes/domain/core.routes";
import { ProjectRoutes } from "@/routes/domain/project.routes";
import { FinanceRoutes } from "@/routes/domain/finance.routes";
import { FieldOpsRoutes } from "@/routes/domain/field-ops.routes";
import { DocumentRoutes } from "@/routes/domain/documents.routes";
import { EquipmentRoutes } from "@/routes/domain/equipment.routes";
import { RfiRoutes } from "@/routes/domain/rfis.routes";
import { LaborRoutes } from "@/routes/domain/labor.routes";
import { ComplianceRoutes } from "@/routes/domain/compliance.routes";
import { ProcurementRoutes } from "@/routes/domain/procurement.routes";
import { CrmRoutes } from "@/routes/domain/crm.routes";
import { PillarAIRoutes } from "@/routes/domain/pillar-ai.routes";

export function ProtectedRouteWrapper({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading, currentTenantId, memberships } =
    useAuthStore();

  if (isLoading) return <LoadingSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!currentTenantId || memberships.length === 0) {
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
}

export const ProtectedRoutes = (
  <Route
    element={
      <ProtectedRouteWrapper>
        <DashboardLayout />
      </ProtectedRouteWrapper>
    }
  >
    {CoreRoutes}
    {ProjectRoutes}
    {FinanceRoutes}
    {FieldOpsRoutes}
    {DocumentRoutes}
    {EquipmentRoutes}
    {RfiRoutes}
    {LaborRoutes}
    {ComplianceRoutes}
    {ProcurementRoutes}
    {CrmRoutes}
    {PillarAIRoutes}
  </Route>
);
