import { lazy } from "react";
import { Route } from "react-router-dom";

const VendorsPage = lazy(() =>
  import("@/features/procurement/pages/VendorsPage").then((m) => ({
    default: m.VendorsPage,
  })),
);
const VendorRiskPage = lazy(() =>
  import("@/features/procurement/pages/VendorRiskPage").then((m) => ({
    default: m.VendorRiskPage,
  })),
);
const VendorProfilePage = lazy(() =>
  import("@/features/procurement/pages/VendorProfilePage").then((m) => ({
    default: m.VendorProfilePage,
  })),
);
const PurchaseOrdersPage = lazy(() =>
  import("@/features/procurement/pages/PurchaseOrdersPage").then((m) => ({
    default: m.PurchaseOrdersPage,
  })),
);
const PurchaseOrderDetailPage = lazy(() =>
  import("@/features/procurement/pages/PurchaseOrderDetailPage").then((m) => ({
    default: m.PurchaseOrderDetailPage,
  })),
);
const BidPackagesPage = lazy(() =>
  import("@/features/procurement/pages/BidPackagesPage").then((m) => ({
    default: m.BidPackagesPage,
  })),
);
const BidLevelingMatrixPage = lazy(() =>
  import("@/features/procurement/pages/BidLevelingMatrixPage").then((m) => ({
    default: m.BidLevelingMatrixPage,
  })),
);

export const ProcurementRoutes = (
  <>
    <Route path="/vendors" element={<VendorsPage />} />
    <Route path="/vendor-risk" element={<VendorRiskPage />} />
    <Route path="/vendor-risk/:vendorId" element={<VendorProfilePage />} />
    <Route
      path="/projects/:projectId/purchase-orders"
      element={<PurchaseOrdersPage />}
    />
    <Route
      path="/projects/:projectId/purchase-orders/:purchaseOrderId"
      element={<PurchaseOrderDetailPage />}
    />
    <Route
      path="/projects/:projectId/procurement/bid-packages"
      element={<BidPackagesPage />}
    />
    <Route
      path="/projects/:projectId/procurement/bid-packages/:id/leveling"
      element={<BidLevelingMatrixPage />}
    />
  </>
);
