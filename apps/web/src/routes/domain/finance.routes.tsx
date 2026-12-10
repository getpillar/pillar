import { lazy } from "react";
import { Route } from "react-router-dom";

const BudgetAnalyticsPage = lazy(() =>
  import("@/features/budget/pages/BudgetAnalyticsPage").then((m) => ({
    default: m.BudgetAnalyticsPage,
  })),
);
const ExpensesPage = lazy(() =>
  import("@/features/budget/pages/ExpensesPage").then((m) => ({
    default: m.ExpensesPage,
  })),
);
const ChangeOrdersPage = lazy(() =>
  import("@/features/change-orders/pages/ChangeOrdersPage").then((m) => ({
    default: m.ChangeOrdersPage,
  })),
);
const RetainagePage = lazy(() =>
  import("@/features/finance/pages/RetainagePage").then((m) => ({
    default: m.RetainagePage,
  })),
);
const PaymentApplicationsPage = lazy(() =>
  import("@/features/finance/pages/PaymentApplicationsPage").then((m) => ({
    default: m.PaymentApplicationsPage,
  })),
);
const CheckRunsPage = lazy(() =>
  import("@/features/finance/pages/CheckRunsPage").then((m) => ({
    default: m.CheckRunsPage,
  })),
);
const PerDiemPage = lazy(() =>
  import("@/features/finance/pages/PerDiemPage").then((m) => ({
    default: m.PerDiemPage,
  })),
);
const LienWaiversPage = lazy(() =>
  import("@/features/projects/pages/LienWaiversPage").then((m) => ({
    default: m.LienWaiversPage,
  })),
);
const LedgerPage = lazy(() =>
  import("@/features/finance/pages/LedgerPage").then((m) => ({
    default: m.LedgerPage,
  })),
);
const CashFlowPage = lazy(() =>
  import("@/features/finance/pages/CashFlowPage").then((m) => ({
    default: m.CashFlowPage,
  })),
);
const EnterpriseConsolidationPage = lazy(() =>
  import("@/features/finance/pages/EnterpriseConsolidationPage").then((m) => ({
    default: m.EnterpriseConsolidationPage,
  })),
);
const TaxAndApprovalsPage = lazy(() =>
  import("@/features/finance/pages/TaxAndApprovalsPage").then((m) => ({
    default: m.TaxAndApprovalsPage,
  })),
);

export const FinanceRoutes = (
  <>
    <Route
      path="/projects/:projectId/budget"
      element={<BudgetAnalyticsPage />}
    />
    <Route path="/expenses" element={<ExpensesPage />} />
    <Route
      path="/projects/:projectId/change-orders"
      element={<ChangeOrdersPage />}
    />
    <Route path="/finance/check-runs" element={<CheckRunsPage />} />
    <Route path="/finance/retainage" element={<RetainagePage />} />
    <Route path="/finance/per-diem" element={<PerDiemPage />} />
    <Route path="/finance/ledger" element={<LedgerPage />} />
    <Route path="/finance/cash-flow" element={<CashFlowPage />} />
    <Route
      path="/finance/consolidation"
      element={<EnterpriseConsolidationPage />}
    />
    <Route path="/finance/tax-approvals" element={<TaxAndApprovalsPage />} />
    <Route
      path="/projects/:projectId/payment-applications"
      element={<PaymentApplicationsPage />}
    />
    <Route
      path="/projects/:projectId/lien-waivers"
      element={<LienWaiversPage />}
    />
    <Route path="/projects/:projectId/per-diem" element={<PerDiemPage />} />
    <Route path="/projects/:projectId/retainage" element={<RetainagePage />} />
    <Route path="/projects/:projectId/ledger" element={<LedgerPage />} />
    <Route path="/projects/:projectId/cash-flow" element={<CashFlowPage />} />
  </>
);
