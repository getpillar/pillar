import {
  Task,
  FinancialLedgerRecord,
  ProjectRiskScore,
  RFI,
  Inspection,
  BudgetItem,
  SafetyIncident,
  ComplianceAlert,
  PurchaseOrder,
  Prisma,
} from "@pillar/database";

export const mockTask = (overrides?: Partial<Task>): Task => ({
  id: "task-1",
  tenantId: "tenant-1",
  projectId: "proj-1",
  title: "Test Task",
  description: null,
  status: "pending",
  startDate: new Date(),
  dueDate: new Date(),
  estimatedHours: 8,
  parentId: null,
  priority: "medium",
  completedAt: null,
  actualHours: null,
  subcontractorId: null,
  sortOrder: 0,
  progressPercent: 0,
  color: null,
  assignedTo: null,
  dependsOn: [],
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
  ...overrides,
});

export const mockFinancialLedgerRecord = (
  overrides?: Partial<FinancialLedgerRecord>,
): FinancialLedgerRecord => ({
  id: "ledger-1",
  tenantId: "tenant-1",
  projectId: "proj-1",
  legalEntityId: null,
  amount: new Prisma.Decimal(1000),
  currency: "USD",
  baseCurrency: "USD",
  fxRate: new Prisma.Decimal(1),
  baseAmount: new Prisma.Decimal(1000),
  entryType: "DEBIT",
  sourceCategory: "EXPENSE",
  sourceId: "exp-1",
  description: "Test Transaction",
  metadata: null,
  recordedAt: new Date(),
  recordedBy: "user-1",
  ...overrides,
});

export const mockProjectRiskScore = (
  overrides?: Partial<ProjectRiskScore>,
): ProjectRiskScore => ({
  id: "risk-1",
  tenantId: "tenant-1",
  projectId: "proj-1",
  snapshotDate: new Date(),
  overallScore: new Prisma.Decimal(50),
  trendDirection: "stable",
  scheduleRiskScore: new Prisma.Decimal(50),
  financialRiskScore: new Prisma.Decimal(50),
  safetyRiskScore: new Prisma.Decimal(50),
  qualityRiskScore: new Prisma.Decimal(50),
  complianceRiskScore: new Prisma.Decimal(50),
  activeRisks: [],
  recommendations: [],
  createdAt: new Date(),
  ...overrides,
});

export const mockRFI = (overrides?: Partial<RFI>): RFI =>
  ({
    id: "rfi-1",
    tenantId: "t-1",
    projectId: "p-1",
    number: 1,
    title: "T",
    question: "Q",
    status: "open",
    priority: "normal",
    createdAt: new Date(),
    updatedAt: new Date(),
    creatorId: "u-1",
    deletedAt: null,
    assignedTo: null,
    dueDate: null,
    category: null,
    ...overrides,
  }) as RFI;

export const mockInspection = (overrides?: Partial<Inspection>): Inspection =>
  ({
    id: "ins-1",
    tenantId: "t-1",
    projectId: "p-1",
    title: "T",
    type: "safety",
    status: "scheduled",
    result: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
    inspectionDate: new Date(),
    inspectorId: "u-1",
    location: null,
    notes: null,
    deletedAt: null,
    ...overrides,
  }) as Inspection;

export const mockBudgetItem = (overrides?: Partial<BudgetItem>): BudgetItem =>
  ({
    id: "b-1",
    tenantId: "t-1",
    projectId: "p-1",
    costCode: "C",
    description: "D",
    estimatedCost: new Prisma.Decimal(100),
    actualCost: new Prisma.Decimal(0),
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    categoryId: null,
    notes: null,
    ...overrides,
  }) as BudgetItem;

export const mockSafetyIncident = (
  overrides?: Partial<SafetyIncident>,
): SafetyIncident =>
  ({
    id: "si-1",
    tenantId: "t-1",
    projectId: "p-1",
    incidentNumber: "1",
    title: "T",
    description: "D",
    severity: "high",
    status: "open",
    incidentDate: new Date(),
    reportedBy: "u-1",
    createdAt: new Date(),
    updatedAt: new Date(),
    location: null,
    immediateAction: null,
    rootCause: null,
    weatherConditions: null,
    ...overrides,
  }) as SafetyIncident;

export const mockComplianceAlert = (
  overrides?: Partial<ComplianceAlert>,
): ComplianceAlert =>
  ({
    id: "ca-1",
    tenantId: "t-1",
    type: "T",
    severity: "high",
    title: "T",
    description: "D",
    isResolved: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    resolvedAt: null,
    resolvedBy: null,
    resolutionNotes: null,
    projectId: null,
    workerId: null,
    vendorId: null,
    ...overrides,
  }) as ComplianceAlert;

export const mockPurchaseOrder = (
  overrides?: Partial<PurchaseOrder>,
): PurchaseOrder =>
  ({
    id: "po-1",
    tenantId: "t-1",
    projectId: "p-1",
    poNumber: "1",
    vendorId: "v-1",
    status: "draft",
    totalAmount: new Prisma.Decimal(0),
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: "u-1",
    expectedDelivery: null,
    deliveryLocation: null,
    notes: null,
    approvedAt: null,
    approvedBy: null,
    ...overrides,
  }) as PurchaseOrder;
