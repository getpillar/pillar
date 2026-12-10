/**
 * Centralized Query Key Factories
 *
 * Used for React Query cache keys to ensure consistency and prevent typos.
 * Follows the pattern: [domain, ...modifiers, ...identifiers]
 */

export const activityKeys = {
  all: ["activity"] as const,
  lists: () => [...activityKeys.all, "list"] as const,
  list: (projectId: string) => [...activityKeys.lists(), projectId] as const,
};

export const analyticsKeys = {
  all: ["analytics"] as const,
  summary: () => [...analyticsKeys.all, "summary"] as const,
  subcontractorPerformance: () =>
    [...analyticsKeys.all, "subcontractor-performance"] as const,
  evmPortfolio: () => [...analyticsKeys.all, "evm", "portfolio"] as const,
  evmProject: (projectId: string) =>
    [...analyticsKeys.all, "evm", "project", projectId] as const,
};

export const authKeys = {
  all: ["auth"] as const,
  invitationPreview: (token: string) =>
    [...authKeys.all, "invitation-preview", token] as const,
};

export const bimKeys = {
  all: ["bim"] as const,
  models: () => [...bimKeys.all, "models"] as const,
  model: (id: string) => [...bimKeys.models(), id] as const,
};

export const budgetKeys = {
  all: ["budget"] as const,
  burndown: (projectId: string) =>
    [...budgetKeys.all, "burndown", projectId] as const,
  analytics: (projectId: string) =>
    [...budgetKeys.all, "analytics", projectId] as const,
  expenses: () => [...budgetKeys.all, "expenses"] as const,
  expensesList: (statusFilter?: string) =>
    [...budgetKeys.expenses(), statusFilter ?? "all"] as const,
};

export const changeOrderKeys = {
  all: ["change-orders"] as const,
  project: (projectId: string) => [...changeOrderKeys.all, projectId] as const,
  list: (projectId: string, filter?: string) =>
    [...changeOrderKeys.project(projectId), filter ?? "all"] as const,
};

export const complianceKeys = {
  all: ["compliance"] as const,
  workerCertifications: (workerId: string) =>
    [...complianceKeys.all, "worker-certifications", workerId] as const,
  toolBoxTalks: (projectId?: string) =>
    [...complianceKeys.all, "tool-box-talks", projectId] as const,
  toolBoxTalkTemplates: () =>
    [...complianceKeys.all, "tool-box-talk-templates"] as const,
  safetyDashboard: (projectId: string) =>
    [
      ...complianceKeys.all,
      "safety-intelligence-dashboard",
      projectId,
    ] as const,
  safetyTrends: (projectId: string) =>
    [...complianceKeys.all, "safety-intelligence-trends", projectId] as const,
  insuranceCertificates: (projectId?: string) =>
    [...complianceKeys.all, "insurance-certificates", projectId] as const,
  dashboardSummary: () =>
    [...complianceKeys.all, "compliance-dashboard-summary"] as const,
  alerts: (severity?: string) =>
    [...complianceKeys.all, "compliance-alerts", severity] as const,
};

export const laborKeys = {
  all: ["labor"] as const,
  workersList: (tradeFilter?: string) =>
    [...laborKeys.all, "workers-list", tradeFilter ?? "all"] as const,
  workerDetail: (id: string) => [...laborKeys.all, "worker", id] as const,
  timecards: (projectId?: string) =>
    [...laborKeys.all, "timecards", projectId ?? "all"] as const,
  capacitySummary: (startDate: string, endDate: string, projectId?: string) =>
    [
      ...laborKeys.all,
      "capacity-summary",
      startDate,
      endDate,
      projectId ?? "all",
    ] as const,
  burnoutAlerts: () => [...laborKeys.all, "burnout-alerts"] as const,
  allShifts: (startDate: string, endDate: string, projectId?: string) =>
    [
      ...laborKeys.all,
      "all-shifts",
      startDate,
      endDate,
      projectId ?? "all",
    ] as const,
};

export const documentKeys = {
  all: ["documents"] as const,
  project: (projectId: string) => [...documentKeys.all, projectId] as const,
  list: (projectId: string, folderId?: string) =>
    [...documentKeys.project(projectId), folderId ?? "root"] as const,
  docsForVersions: (projectId: string) =>
    [...documentKeys.all, "docs-for-versions", projectId] as const,
  versions: (docId: string) =>
    [...documentKeys.all, "doc-versions", docId] as const,
  approvals: (docId: string) =>
    [...documentKeys.all, "doc-approvals", docId] as const,
  revisionCompare: (
    docId: string,
    versionA: string | number,
    versionB: string | number,
  ) =>
    [
      ...documentKeys.all,
      "revision-compare",
      docId,
      String(versionA),
      String(versionB),
    ] as const,
  photos: (projectId: string, category?: string) =>
    [...documentKeys.all, "photos", projectId, category ?? "all"] as const,
  photoStats: (projectId: string) =>
    [...documentKeys.all, "photo-stats", projectId] as const,
  blueprintPins: (versionId: string) =>
    [...documentKeys.all, "blueprint-pins", versionId] as const,
  blueprints: (projectId: string) =>
    [...documentKeys.all, "blueprints", projectId] as const,
  bottlenecks: (projectId?: string) =>
    [...documentKeys.all, "bottlenecks", projectId ?? "portfolio"] as const,
};

export const equipmentKeys = {
  all: ["equipment"] as const,
  detail: (id: string) => [...equipmentKeys.all, id] as const,
  list: (filter?: string, category?: string) =>
    [...equipmentKeys.all, filter ?? "all", category ?? "all"] as const,
  fuelLogs: (id: string) => [...equipmentKeys.all, "fuel-logs", id] as const,
  fuelSummary: (id: string) =>
    [...equipmentKeys.all, "fuel-summary", id] as const,
  mileageLogs: (id: string) =>
    [...equipmentKeys.all, "mileage-logs", id] as const,
  mileageSummary: (year?: number) =>
    [
      ...equipmentKeys.all,
      "mileage-summary",
      year?.toString() ?? "all",
    ] as const,
};
export const fieldOpsKeys = {
  all: ["field-ops"] as const,
  utilityLocates: (projectId: string) =>
    [...fieldOpsKeys.all, "utility-locates", projectId] as const,
  siteLogistics: (projectId: string) =>
    [...fieldOpsKeys.all, "site-logistics", projectId] as const,
  safetyIncidents: (projectId?: string, status?: string) =>
    [
      ...fieldOpsKeys.all,
      "safety-incidents",
      projectId ?? "all",
      status ?? "all",
    ] as const,
  resourceBookings: (projectId: string) =>
    [...fieldOpsKeys.all, "resource-bookings", projectId] as const,
  punchList: (projectId: string, status?: string) =>
    [...fieldOpsKeys.all, "punch-list", projectId, status ?? "all"] as const,
  inspections: (projectId: string, status?: string) =>
    [...fieldOpsKeys.all, "inspections", projectId, status ?? "all"] as const,
  fipChecklists: (projectId: string) =>
    [...fieldOpsKeys.all, "fip-checklists", projectId] as const,
  wasteManagement: (projectId: string) =>
    [...fieldOpsKeys.all, "waste-management", projectId] as const,
};
export const financeKeys = {
  all: ["finance"] as const,
  retainageSummary: (projectId: string) =>
    [...financeKeys.all, "retainage-summary", projectId] as const,
  retainageRecords: (projectId: string) =>
    [...financeKeys.all, "retainage-records", projectId] as const,
  perDiem: (projectId: string) =>
    [...financeKeys.all, "per-diem", projectId] as const,
  paymentApplications: (projectId: string) =>
    [...financeKeys.all, "payment-applications", projectId] as const,
  checkRuns: () => [...financeKeys.all, "check-runs"] as const,
  pendingPayables: () => [...financeKeys.all, "pending-payables"] as const,
  ledger: (projectId: string, filters?: Record<string, unknown>) =>
    [...financeKeys.all, "ledger", projectId, filters ?? {}] as const,
};
export const inventoryKeys = {
  all: ["inventory"] as const,
  material: (id: string) => [...inventoryKeys.all, "material", id] as const,
  summary: (projectId: string) =>
    [...inventoryKeys.all, "summary", projectId] as const,
  materials: (projectId: string, status?: string) =>
    [...inventoryKeys.all, "materials", projectId, status ?? "all"] as const,
};

export const notificationKeys = {
  all: ["notifications"] as const,
  list: (filter?: string) =>
    [...notificationKeys.all, "list", filter ?? "all"] as const,
  count: () => [...notificationKeys.all, "count"] as const,
  preferences: (userId?: string) =>
    [...notificationKeys.all, "preferences", userId ?? "me"] as const,
};

export const permitKeys = {
  all: ["permits"] as const,
  list: (projectId?: string, query?: Record<string, unknown>) =>
    [...permitKeys.all, "list", projectId ?? "all", query ?? {}] as const,
  detail: (id: string) => [...permitKeys.all, "detail", id] as const,
  expiring: (params?: Record<string, unknown>) =>
    [...permitKeys.all, "expiring", params ?? {}] as const,
};

export const portalKeys = {
  all: ["portals"] as const,
  client: (token: string) => [...portalKeys.all, "client", token] as const,
  clientOverview: (token: string) =>
    [...portalKeys.all, "client", token, "overview"] as const,
  clientProgress: (token: string) =>
    [...portalKeys.all, "client", token, "progress"] as const,
  clientPhotos: (token: string, category?: string) =>
    [...portalKeys.all, "client", token, "photos", category ?? "all"] as const,
  clientTimeline: (token: string) =>
    [...portalKeys.all, "client", token, "timeline"] as const,
  clientUpdates: (token: string) =>
    [...portalKeys.all, "client", token, "updates"] as const,
  clientBudget: (token: string) =>
    [...portalKeys.all, "client", token, "budget"] as const,
};

export const customerKeys = {
  all: ["customer"] as const,
  profile: () => [...customerKeys.all, "profile"] as const,
  dashboard: () => [...customerKeys.all, "dashboard"] as const,
  tickets: () => [...customerKeys.all, "tickets"] as const,
  ticketList: (query?: Record<string, unknown>) =>
    [...customerKeys.all, "tickets", "list", query ?? {}] as const,
  ticketDetail: (id: string) =>
    [...customerKeys.all, "tickets", "detail", id] as const,
  warrantyClaims: () => [...customerKeys.all, "warranty-claims"] as const,
  warrantyClaimList: (query?: Record<string, unknown>) =>
    [...customerKeys.all, "warranty-claims", "list", query ?? {}] as const,
  warrantyClaimDetail: (id: string) =>
    [...customerKeys.all, "warranty-claims", "detail", id] as const,
};

export const procurementKeys = {
  all: ["procurement"] as const,
  vendors: () => [...procurementKeys.all, "vendors"] as const,
  vendorLeaderboard: () =>
    [...procurementKeys.all, "vendor-leaderboard"] as const,
  vendorProfile: (id: string) =>
    [...procurementKeys.all, "vendor-profile", id] as const,
  vendorLogs: (id: string) =>
    [...procurementKeys.all, "vendor-logs", id] as const,
  purchaseOrders: (projectId: string, status?: string) =>
    [
      ...procurementKeys.all,
      "purchase-orders",
      projectId,
      status ?? "all",
    ] as const,
  purchaseOrderDetail: (id: string) =>
    [...procurementKeys.all, "purchase-order", id] as const,
};

export const projectKeys = {
  all: ["projects"] as const,
  list: (search?: string) =>
    [...projectKeys.all, "list", search ?? "all"] as const,
  detail: (id: string) => [...projectKeys.all, "detail", id] as const,
  directory: (projectId: string) =>
    [...projectKeys.all, "directory", projectId] as const,
  timeline: (projectId: string) =>
    [...projectKeys.all, "timeline", projectId] as const,
  timelineOverdue: (projectId: string) =>
    [...projectKeys.all, "timeline-overdue", projectId] as const,
  health: (id: string) => [...projectKeys.all, "health", id] as const,
  updates: (id: string) => [...projectKeys.all, "updates", id] as const,
  meetings: (projectId: string) =>
    [...projectKeys.all, "meetings", projectId] as const,
  meetingDetail: (meetingId: string) =>
    [...projectKeys.all, "meeting", meetingId] as const,
  lienWaivers: (id: string) =>
    [...projectKeys.all, "lien-waivers", id] as const,
  taskVelocity: (projectId: string) =>
    [...projectKeys.all, "task-velocity", projectId] as const,
  riskRadar: (projectId: string) =>
    [...projectKeys.all, "risk-radar", projectId] as const,
  forecast: (projectId: string) =>
    [...projectKeys.all, "forecast", projectId] as const,
  cashflowForecast: (projectId: string) =>
    [...projectKeys.all, "cashflow-forecast", projectId] as const,
};
export const reportKeys = {
  all: ["reports"] as const,
  weatherDelays: (projectId: string, typeFilter?: string) =>
    [
      ...reportKeys.all,
      "weather-delays",
      projectId,
      typeFilter ?? "all",
    ] as const,
  weatherDelaysSummary: (projectId: string) =>
    [...reportKeys.all, "weather-delays-summary", projectId] as const,
  progress: (projectId: string, period: string, offset: number) =>
    [...reportKeys.all, "progress", projectId, period, offset] as const,
  daily: (projectId?: string) =>
    [...reportKeys.all, "daily", projectId ?? "all"] as const,
  ownerReports: (projectId?: string) =>
    [...reportKeys.all, "owner-reports", projectId ?? "all"] as const,
  ownerReportDetail: (projectId: string, reportId: string) =>
    [...reportKeys.all, "owner-report", projectId, reportId] as const,
};
export const rfiKeys = {
  all: ["rfis"] as const,
  list: (projectId: string, filter?: string) =>
    [...rfiKeys.all, "list", projectId, filter ?? "all"] as const,
  detail: (id: string) => [...rfiKeys.all, "detail", id] as const,
  routingRules: (projectId: string) =>
    [...rfiKeys.all, "routing-rules", projectId] as const,
};
export const settingKeys = {
  all: ["settings"] as const,
  invitations: () => [...settingKeys.all, "invitations"] as const,
  members: () => [...settingKeys.all, "members"] as const,
  erpConnections: () => [...settingKeys.all, "erp-connections"] as const,
  erpProviders: () => [...settingKeys.all, "erp-providers"] as const,
};
export const subcontractorKeys = {
  all: ["subcontractors"] as const,
  list: (search?: string) =>
    [...subcontractorKeys.all, "list", search ?? "all"] as const,
  expiring: () => [...subcontractorKeys.all, "expiring"] as const,
  detail: (id: string) => [...subcontractorKeys.all, "detail", id] as const,
  genome: (id: string) => [...subcontractorKeys.all, "genome", id] as const,
};
export const submittalKeys = {
  all: ["submittals"] as const,
  list: (projectId: string) =>
    [...submittalKeys.all, "list", projectId] as const,
  detail: (id: string) => [...submittalKeys.all, "detail", id] as const,
  history: (id: string) => [...submittalKeys.all, "history", id] as const,
};

export const biddingKeys = {
  all: ["bidding"] as const,
  projects: () => [...biddingKeys.all, "projects"] as const,
  project: (id: string) => [...biddingKeys.projects(), id] as const,
  bids: (projectId: string) =>
    [...biddingKeys.project(projectId), "bids"] as const,
  bid: (id: string) => [...biddingKeys.all, "bid", id] as const,
};

export const crmKeys = {
  all: ["crm"] as const,
  contacts: () => [...crmKeys.all, "contacts"] as const,
  contact: (id: string) => [...crmKeys.contacts(), id] as const,
  leads: () => [...crmKeys.all, "leads"] as const,
  lead: (id: string) => [...crmKeys.leads(), id] as const,
};

export const propertyKeys = {
  all: ["properties"] as const,
  list: () => [...propertyKeys.all, "list"] as const,
  detail: (id: string) => [...propertyKeys.all, "detail", id] as const,
};

export const concreteKeys = {
  all: ["concrete"] as const,
  pours: (projectId: string) =>
    [...concreteKeys.all, "pours", projectId] as const,
  pour: (id: string) => [...concreteKeys.all, "pour", id] as const,
  mixDesigns: (projectId: string) =>
    [...concreteKeys.all, "mix-designs", projectId] as const,
};

export const taskKeys = {
  all: ["tasks"] as const,
  project: (projectId: string) =>
    [...taskKeys.all, "project", projectId] as const,
  list: (projectId: string, filter?: string) =>
    [...taskKeys.project(projectId), "list", filter ?? "all"] as const,
  detail: (taskId: string) => [...taskKeys.all, "detail", taskId] as const,
  cpm: (projectId: string) => [...taskKeys.project(projectId), "cpm"] as const,
  baselines: (projectId: string) =>
    [...taskKeys.project(projectId), "baselines"] as const,
  baselineCompare: (projectId: string, baselineId: string) =>
    [...taskKeys.baselines(projectId), "compare", baselineId] as const,
};

export const pillarAIKeys = {
  all: ["pillar-ai"] as const,
  cards: () => [...pillarAIKeys.all, "cards"] as const,
  cardsList: (filters?: Record<string, unknown>) =>
    [...pillarAIKeys.cards(), filters ?? {}] as const,
  card: (id: string) => [...pillarAIKeys.all, "card", id] as const,
  runs: (filters?: Record<string, unknown>) =>
    [...pillarAIKeys.all, "runs", filters ?? {}] as const,
  costs: (filters?: Record<string, unknown>) =>
    [...pillarAIKeys.all, "costs", filters ?? {}] as const,
};

export const enterpriseFinanceKeys = {
  all: ["enterprise-finance"] as const,
  entities: () => [...enterpriseFinanceKeys.all, "entities"] as const,
  periods: (filters?: Record<string, unknown>) =>
    [...enterpriseFinanceKeys.all, "periods", filters ?? {}] as const,
  fxRates: (filters?: Record<string, unknown>) =>
    [...enterpriseFinanceKeys.all, "fx-rates", filters ?? {}] as const,
  consolidation: (params?: Record<string, unknown>) =>
    [...enterpriseFinanceKeys.all, "consolidation", params ?? {}] as const,
};

export const taxAndApprovalKeys = {
  all: ["tax-and-approvals"] as const,
  taxProfiles: (includeInactive?: boolean) =>
    [
      ...taxAndApprovalKeys.all,
      "tax-profiles",
      Boolean(includeInactive),
    ] as const,
  approvalMatrices: (entityType?: string) =>
    [
      ...taxAndApprovalKeys.all,
      "approval-matrices",
      entityType ?? "all",
    ] as const,
  approvalRequests: (params?: Record<string, unknown>) =>
    [...taxAndApprovalKeys.all, "approval-requests", params ?? {}] as const,
};
