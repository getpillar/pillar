import { Route } from "react-router-dom";
import { LeadsPipelinePage } from "../../features/crm/pages/LeadsPipelinePage";
import { LeadDetailPage } from "../../features/crm/pages/LeadDetailPage";

export const CrmRoutes = (
  <Route path="crm">
    <Route path="leads" element={<LeadsPipelinePage />} />
    <Route path="leads/:leadId" element={<LeadDetailPage />} />
  </Route>
);
