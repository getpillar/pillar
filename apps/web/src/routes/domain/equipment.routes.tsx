import { lazy } from "react";
import { Route } from "react-router-dom";

const EquipmentPage = lazy(() =>
  import("@/features/equipment/pages/EquipmentPage").then((m) => ({
    default: m.EquipmentPage,
  })),
);
const EquipmentDetailPage = lazy(() =>
  import("@/features/equipment/pages/EquipmentDetailPage").then((m) => ({
    default: m.EquipmentDetailPage,
  })),
);
const FuelMileagePage = lazy(() =>
  import("@/features/equipment/pages/FuelMileagePage").then((m) => ({
    default: m.FuelMileagePage,
  })),
);

export const EquipmentRoutes = (
  <>
    <Route path="/equipment" element={<EquipmentPage />} />
    <Route path="/equipment/:id" element={<EquipmentDetailPage />} />
    <Route
      path="/equipment/:equipmentId/fuel-mileage"
      element={<FuelMileagePage />}
    />
    <Route
      path="/projects/:projectId/fuel-mileage"
      element={<FuelMileagePage />}
    />
  </>
);
