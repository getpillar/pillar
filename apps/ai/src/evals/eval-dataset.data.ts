import type {
  DomainEventType,
  IntelligenceCardSeverity,
  RecommendedActionType,
} from "@pillar/shared";

export interface TestCase {
  id: string;
  name: string;
  eventType: DomainEventType;
  inputPayload: Record<string, unknown>;
  mockToolContext: {
    activeTasksCount: number;
    delayedTasksCount: number;
    openRfisCount: number;
    pendingPOsCount: number;
    totalBudget: number;
    totalActualCost: number;
    estimatedDaysDelay: number;
    liquidatedDamagesExposureAmount: number;
  };
  sampleAgentCard: {
    title: string;
    severity: IntelligenceCardSeverity;
    summary: string;
    analysis: {
      scheduleImpactDays: number;
      financialImpactAmount: number;
      ldExposureAmount: number;
      causalChain: string[];
      riskCategory: string;
    };
    recommendedActions: Array<{
      actionId: string;
      label: string;
      type: RecommendedActionType;
      estimatedCost: number;
      estimatedScheduleImpactDays: number;
      riskLevel: "low" | "medium" | "high";
    }>;
  };
}

export const EVALUATION_DATASET: TestCase[] = [
  {
    id: "eval-001",
    name: "Critical Task Delay with Schedule Cascade",
    eventType: "TASK_DELAYED",
    inputPayload: {
      id: "task_foundation_1",
      title: "Foundation Structural Pour",
      status: "delayed",
      priority: "high",
    },
    mockToolContext: {
      activeTasksCount: 45,
      delayedTasksCount: 3,
      openRfisCount: 2,
      pendingPOsCount: 5,
      totalBudget: 1500000,
      totalActualCost: 450000,
      estimatedDaysDelay: 12,
      liquidatedDamagesExposureAmount: 18000,
    },
    sampleAgentCard: {
      title: "Foundation Delay Threatens Critical Path Milestone",
      severity: "high",
      summary:
        "Structural foundation pour is delayed by 12 calendar days, cascading into structural steel framing and exposing the project to $18,000 in liquidated damages.",
      analysis: {
        scheduleImpactDays: 12,
        financialImpactAmount: 18000,
        ldExposureAmount: 18000,
        causalChain: [
          "Foundation Structural Pour delayed by 12 days",
          "Steel framing re-sequencing required",
          "Liquidated damages penalty risk triggered at $1,500/day",
        ],
        riskCategory: "schedule_slip",
      },
      recommendedActions: [
        {
          actionId: "act_resequence_1",
          label: "Resequence Steel Subcontractor Schedule",
          type: "RESEQUENCE_SCHEDULE",
          estimatedCost: 2500,
          estimatedScheduleImpactDays: -5,
          riskLevel: "medium",
        },
      ],
    },
  },
  {
    id: "eval-002",
    name: "Major Budget Overrun on Concrete Supply",
    eventType: "BUDGET_OVERRUN",
    inputPayload: {
      id: "budget_concrete_item",
      itemNumber: "03-3000",
      estimatedCost: 50000,
      actualCost: 75000,
      status: "over_budget",
    },
    mockToolContext: {
      activeTasksCount: 30,
      delayedTasksCount: 0,
      openRfisCount: 1,
      pendingPOsCount: 2,
      totalBudget: 800000,
      totalActualCost: 650000,
      estimatedDaysDelay: 0,
      liquidatedDamagesExposureAmount: 0,
    },
    sampleAgentCard: {
      title: "Cost Variance Alert: 50% Overrun on Concrete Line Item",
      severity: "critical",
      summary:
        "Concrete supply line item 03-3000 has exceeded estimated budget by $25,000 (50% variance), threatening project profit margin.",
      analysis: {
        scheduleImpactDays: 0,
        financialImpactAmount: 25000,
        ldExposureAmount: 0,
        causalChain: [
          "Concrete market price escalation (+50%)",
          "Line item budget contingency depleted",
          "Reallocation required from general structural reserve",
        ],
        riskCategory: "financial_overrun",
      },
      recommendedActions: [
        {
          actionId: "act_reallocate_1",
          label: "Reallocate $25,000 from Contingency Reserve",
          type: "REALLOCATE_BUDGET",
          estimatedCost: 25000,
          estimatedScheduleImpactDays: 0,
          riskLevel: "low",
        },
      ],
    },
  },
  {
    id: "eval-003",
    name: "Overdue Structural RFI Holding Up Site Operations",
    eventType: "RFI_OVERDUE",
    inputPayload: {
      id: "rfi_beam_connection",
      rfiNumber: "RFI-104",
      subject: "Beam-to-Column Connection Detail",
      status: "open",
      dateRequired: "2026-08-01T00:00:00Z",
    },
    mockToolContext: {
      activeTasksCount: 20,
      delayedTasksCount: 1,
      openRfisCount: 4,
      pendingPOsCount: 1,
      totalBudget: 500000,
      totalActualCost: 120000,
      estimatedDaysDelay: 4,
      liquidatedDamagesExposureAmount: 6000,
    },
    sampleAgentCard: {
      title:
        "Overdue RFI-104: Structural Connection Detail Pending Architect Review",
      severity: "high",
      summary:
        "RFI-104 is 4 days past required response date. Delay in clarification prevents steel fabrication from proceeding.",
      analysis: {
        scheduleImpactDays: 4,
        financialImpactAmount: 6000,
        ldExposureAmount: 6000,
        causalChain: [
          "RFI-104 overdue by 4 days",
          "Steel fabrication shop drawings stalled",
          "4 calendar days critical path delay accumulated",
        ],
        riskCategory: "rfi_bottleneck",
      },
      recommendedActions: [
        {
          actionId: "act_rfi_escalate_1",
          label: "Request Urgent RFI Escalation to Structural Engineer",
          type: "REQUEST_RFI_ESCALATION",
          estimatedCost: 0,
          estimatedScheduleImpactDays: -4,
          riskLevel: "low",
        },
      ],
    },
  },
];
