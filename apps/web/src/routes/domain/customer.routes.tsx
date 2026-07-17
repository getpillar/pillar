import { Route } from "react-router-dom";
import { CustomerLayout } from "@/features/portals/customer/layouts/CustomerLayout";
import { CustomerDashboard } from "@/features/portals/customer/pages/CustomerDashboard";
import { ConstructionTimelinePage } from "@/features/portals/customer/pages/ConstructionTimelinePage";
import { CustomerWarrantyPage } from "@/features/portals/customer/pages/CustomerWarrantyPage";
import { SupportPage } from "@/features/portals/customer/pages/SupportPage";

export const CustomerRoutes = (
  <Route path="customer" element={<CustomerLayout />}>
    <Route index element={<CustomerDashboard />} />
    <Route path="timeline" element={<ConstructionTimelinePage />} />
    <Route path="warranty" element={<CustomerWarrantyPage />} />
    <Route path="support" element={<SupportPage />} />
  </Route>
);
