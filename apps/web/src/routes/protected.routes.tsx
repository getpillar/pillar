import { ReactNode } from "react";
import { Navigate, Route } from "react-router-dom";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { DashboardLayout } from "@/components/layouts/DashboardLayout";
import { LoadingSpinner } from "@/components/ui";

import { CoreRoutes } from "./domain/core.routes";
import { ProjectRoutes } from "./domain/project.routes";
import { FinanceRoutes } from "./domain/finance.routes";
import { FieldOpsRoutes } from "./domain/field-ops.routes";
import { DocumentRoutes } from "./domain/documents.routes";
import { EquipmentRoutes } from "./domain/equipment.routes";
import { RfiRoutes } from "./domain/rfis.routes";
import { LaborRoutes } from "./domain/labor.routes";
import { ComplianceRoutes } from "./domain/compliance.routes";
import { ProcurementRoutes } from "./domain/procurement.routes";

export function ProtectedRouteWrapper({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) return <LoadingSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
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
  </Route>
);
