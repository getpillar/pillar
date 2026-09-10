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
  // 1. TASK_DELAYED — Foundation Structural Pour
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

  // 2. BUDGET_OVERRUN — Major Concrete Supply Line Item Overrun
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

  // 3. RFI_OVERDUE — Structural Beam Connection Detail Pending Architect Review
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

  // 4. PO_STATUS_CHANGED — Long-Lead HVAC Rooftop Units Delayed by 3 Weeks
  {
    id: "eval-004",
    name: "Critical Lead-Time HVAC Equipment Delivery Delay",
    eventType: "PO_STATUS_CHANGED",
    inputPayload: {
      poId: "po_chiller_01",
      poNumber: "PO-4092",
      vendorName: "Trane Commercial",
      status: "delayed",
      expectedDelivery: "2026-11-15T00:00:00Z",
    },
    mockToolContext: {
      activeTasksCount: 60,
      delayedTasksCount: 4,
      openRfisCount: 3,
      pendingPOsCount: 6,
      totalBudget: 4200000,
      totalActualCost: 1900000,
      estimatedDaysDelay: 21,
      liquidatedDamagesExposureAmount: 31500,
    },
    sampleAgentCard: {
      title: "Critical Lead-Time Delay on HVAC Rooftop Unit (PO-4092)",
      severity: "critical",
      summary:
        "Primary HVAC rooftop unit purchase order PO-4092 is delayed by 21 calendar days, postponing mechanical rough-in and threatening building enclosure milestones.",
      analysis: {
        scheduleImpactDays: 21,
        financialImpactAmount: 31500,
        ldExposureAmount: 31500,
        causalChain: [
          "Factory supply chain delay announced on PO-4092",
          "Crane hoist and roof equipment staging pushed back by 21 days",
          "Projected liquidated damages exposure of $31,500",
        ],
        riskCategory: "procurement_delay",
      },
      recommendedActions: [
        {
          actionId: "act_expedite_po_1",
          label: "Authorize Expedited Freight Delivery for PO-4092",
          type: "EXPEDITE_PO",
          estimatedCost: 4500,
          estimatedScheduleImpactDays: -10,
          riskLevel: "medium",
        },
      ],
    },
  },

  // 5. SAFETY_INCIDENT_REPORTED — Trench Excavation Collapse Hazard
  {
    id: "eval-005",
    name: "High-Severity Trench Excavation Shoring Hazard",
    eventType: "SAFETY_INCIDENT_REPORTED",
    inputPayload: {
      incidentId: "inc_safety_89",
      title: "Excavation Shoring Dislodged",
      severity: "high",
      location: "South Retaining Wall",
      oshaRecordable: false,
    },
    mockToolContext: {
      activeTasksCount: 35,
      delayedTasksCount: 1,
      openRfisCount: 2,
      pendingPOsCount: 3,
      totalBudget: 2100000,
      totalActualCost: 850000,
      estimatedDaysDelay: 2,
      liquidatedDamagesExposureAmount: 3000,
    },
    sampleAgentCard: {
      title: "High-Severity Safety Incident: Trench Shoring Wall Shift",
      severity: "critical",
      summary:
        "Excavation wall shoring shifted during heavy compaction. Work halted immediately in South Trench to prevent cave-in and ensure OSHA compliance.",
      analysis: {
        scheduleImpactDays: 2,
        financialImpactAmount: 3000,
        ldExposureAmount: 3000,
        causalChain: [
          "Shoring shifted during backfill vibration",
          "Safety stop-work order issued by Site Safety Officer",
          "Requires immediate certified structural safety inspection before resumption",
        ],
        riskCategory: "safety_hazard",
      },
      recommendedActions: [
        {
          actionId: "act_safety_insp_1",
          label: "Schedule Urgent Trench Shoring Safety Inspection",
          type: "SCHEDULE_SAFETY_INSPECTION",
          estimatedCost: 1200,
          estimatedScheduleImpactDays: 0,
          riskLevel: "low",
        },
      ],
    },
  },

  // 6. CHANGE_ORDER_APPROVED — Owner-Directed Finishes Scope & Budget Addition
  {
    id: "eval-006",
    name: "Owner-Directed Scope Addition Approved",
    eventType: "CHANGE_ORDER_APPROVED",
    inputPayload: {
      changeOrderId: "co_owner_finishes",
      coNumber: "CO-014",
      title: "Executive Suite Millwork & Lighting Upgrade",
      amount: 48000,
      status: "approved",
    },
    mockToolContext: {
      activeTasksCount: 50,
      delayedTasksCount: 2,
      openRfisCount: 1,
      pendingPOsCount: 4,
      totalBudget: 5500000,
      totalActualCost: 3100000,
      estimatedDaysDelay: 0,
      liquidatedDamagesExposureAmount: 0,
    },
    sampleAgentCard: {
      title: "Approved Change Order CO-014: Scope and Budget Addition",
      severity: "info",
      summary:
        "Owner approved Change Order CO-014 for $48,000 covering architectural millwork upgrades. Budget contingency reallocated with zero schedule impact.",
      analysis: {
        scheduleImpactDays: 0,
        financialImpactAmount: 48000,
        ldExposureAmount: 0,
        causalChain: [
          "Owner requested premium architectural woodwork",
          "Change order fully executed with general contractor",
          "Budget lines expanded to accommodate subcontractor contracts",
        ],
        riskCategory: "scope_change",
      },
      recommendedActions: [
        {
          actionId: "act_reallocate_co_1",
          label: "Reallocate $48,000 to Division 06 Millwork Line Item",
          type: "REALLOCATE_BUDGET",
          estimatedCost: 48000,
          estimatedScheduleImpactDays: 0,
          riskLevel: "low",
        },
      ],
    },
  },

  // 7. INSPECTION_FAILED — Electrical Rough-In Code Non-Compliance
  {
    id: "eval-007",
    name: "Failed Municipal Electrical Rough-In Inspection",
    eventType: "INSPECTION_FAILED",
    inputPayload: {
      inspectionId: "insp_elec_failed",
      inspectionType: "Electrical Rough-In",
      inspector: "City Building Department",
      result: "failed",
      notes: "Fire damper conduit clearance does not meet NEC 300.22",
    },
    mockToolContext: {
      activeTasksCount: 40,
      delayedTasksCount: 2,
      openRfisCount: 3,
      pendingPOsCount: 2,
      totalBudget: 3400000,
      totalActualCost: 1800000,
      estimatedDaysDelay: 5,
      liquidatedDamagesExposureAmount: 7500,
    },
    sampleAgentCard: {
      title: "Failed Municipal Electrical Inspection: NEC Code Violation",
      severity: "high",
      summary:
        "City building inspector failed electrical rough-in inspection due to conduit clearance non-compliance, halting drywall installation by 5 days.",
      analysis: {
        scheduleImpactDays: 5,
        financialImpactAmount: 7500,
        ldExposureAmount: 7500,
        causalChain: [
          "Inspector cited clearance non-compliance under NEC 300.22",
          "Drywall inspection and close-in permit locked pending re-inspection",
          "Electrical subcontractor remediation required",
        ],
        riskCategory: "quality_compliance",
      },
      recommendedActions: [
        {
          actionId: "act_resequence_elec_1",
          label: "Resequence Drywall Framing and Expedite Electrical Rework",
          type: "RESEQUENCE_SCHEDULE",
          estimatedCost: 3200,
          estimatedScheduleImpactDays: -3,
          riskLevel: "medium",
        },
      ],
    },
  },

  // 8. PERMIT_EXPIRING — Groundwater Dewatering Permit Expiring in 14 Days
  {
    id: "eval-008",
    name: "Regulatory Groundwater Dewatering Permit Expiring",
    eventType: "PERMIT_EXPIRING",
    inputPayload: {
      permitId: "permit_env_dewater",
      permitNumber: "ENV-2026-88",
      permitType: "Groundwater Dewatering",
      expiresAt: "2026-09-24T00:00:00Z",
      agency: "State Dept of Environmental Protection",
    },
    mockToolContext: {
      activeTasksCount: 30,
      delayedTasksCount: 1,
      openRfisCount: 1,
      pendingPOsCount: 3,
      totalBudget: 1900000,
      totalActualCost: 600000,
      estimatedDaysDelay: 10,
      liquidatedDamagesExposureAmount: 15000,
    },
    sampleAgentCard: {
      title: "Urgent Permit Expiration: Environmental Dewatering Notice",
      severity: "high",
      summary:
        "Groundwater dewatering permit ENV-2026-88 expires in 14 calendar days. Unrenewed permit triggers immediate municipal stop-work order on foundation basement excavations.",
      analysis: {
        scheduleImpactDays: 10,
        financialImpactAmount: 15000,
        ldExposureAmount: 15000,
        causalChain: [
          "Permit expiration deadline approaching within 14 days",
          "Failure to renew risks regulatory shutdown of site pumps",
          "Potential 10-day delay to foundation slab waterproofing",
        ],
        riskCategory: "regulatory_compliance",
      },
      recommendedActions: [
        {
          actionId: "act_permit_escalation_1",
          label: "Request Urgent Agency Clarification and Expedited Renewal",
          type: "REQUEST_RFI_ESCALATION",
          estimatedCost: 800,
          estimatedScheduleImpactDays: 0,
          riskLevel: "low",
        },
      ],
    },
  },

  // 9. TASK_DELAYED — MEP Plumbing Subcontractor Labor Bottleneck
  {
    id: "eval-009",
    name: "MEP Subcontractor Staffing Deficit Delaying Drywall Sequence",
    eventType: "TASK_DELAYED",
    inputPayload: {
      id: "task_mep_plumb",
      title: "Plumbing Overhead Rough-In Level 3",
      status: "delayed",
      reason: "Subcontractor journeyman shortage",
    },
    mockToolContext: {
      activeTasksCount: 52,
      delayedTasksCount: 3,
      openRfisCount: 2,
      pendingPOsCount: 4,
      totalBudget: 3800000,
      totalActualCost: 2100000,
      estimatedDaysDelay: 7,
      liquidatedDamagesExposureAmount: 10500,
    },
    sampleAgentCard: {
      title: "Overhead Plumbing Delay Impairs Drywall Schedule Sequence",
      severity: "medium",
      summary:
        "Level 3 plumbing rough-in is delayed by 7 calendar days on the project schedule due to subcontractor labor shortage, preventing wall insulation and sheetrock installation.",
      analysis: {
        scheduleImpactDays: 7,
        financialImpactAmount: 10500,
        ldExposureAmount: 10500,
        causalChain: [
          "Subcontractor operating at 50% labor staffing",
          "Overhead rough-in inspection postponed",
          "Drywall subcontractor unable to mobilize to Level 3",
        ],
        riskCategory: "schedule_slip",
      },
      recommendedActions: [
        {
          actionId: "act_resequence_mep_1",
          label: "Resequence Insulation Crew to Level 4 Priority",
          type: "RESEQUENCE_SCHEDULE",
          estimatedCost: 1500,
          estimatedScheduleImpactDays: -4,
          riskLevel: "low",
        },
      ],
    },
  },

  // 10. PO_STATUS_CHANGED — Structural Steel Joists Backordered at Mill
  {
    id: "eval-010",
    name: "Structural Steel Joist Fabricator Backorder",
    eventType: "PO_STATUS_CHANGED",
    inputPayload: {
      poId: "po_joist_steel",
      poNumber: "PO-5110",
      vendorName: "Vulcraft Steel",
      status: "backordered",
      expectedDelivery: "2026-10-30T00:00:00Z",
    },
    mockToolContext: {
      activeTasksCount: 48,
      delayedTasksCount: 2,
      openRfisCount: 1,
      pendingPOsCount: 5,
      totalBudget: 4900000,
      totalActualCost: 2800000,
      estimatedDaysDelay: 14,
      liquidatedDamagesExposureAmount: 21000,
    },
    sampleAgentCard: {
      title: "Supply Chain Alert: Steel Joists Backordered on PO-5110",
      severity: "high",
      summary:
        "Structural steel joist package PO-5110 is backordered at the mill by 14 days, impacting roof deck placement and weatherproofing.",
      analysis: {
        scheduleImpactDays: 14,
        financialImpactAmount: 21000,
        ldExposureAmount: 21000,
        causalChain: [
          "Mill rolling schedule postponed joist production",
          "Roof decking installation delayed by 14 days",
          "Potential exposure to interior weather damages",
        ],
        riskCategory: "procurement_delay",
      },
      recommendedActions: [
        {
          actionId: "act_expedite_steel_1",
          label: "Authorize Priority Mill Surcharge to Expedite Delivery",
          type: "EXPEDITE_PO",
          estimatedCost: 5000,
          estimatedScheduleImpactDays: -8,
          riskLevel: "medium",
        },
      ],
    },
  },

  // 11. BUDGET_OVERRUN — Unforeseen Subsurface Soil Remediation Overrun
  {
    id: "eval-011",
    name: "Significant Cost Variance on Subsurface Soil Remediation",
    eventType: "BUDGET_OVERRUN",
    inputPayload: {
      id: "budget_soil_remed",
      itemNumber: "02-1000",
      estimatedCost: 40000,
      actualCost: 82000,
      status: "over_budget",
    },
    mockToolContext: {
      activeTasksCount: 28,
      delayedTasksCount: 0,
      openRfisCount: 0,
      pendingPOsCount: 2,
      totalBudget: 2700000,
      totalActualCost: 1400000,
      estimatedDaysDelay: 0,
      liquidatedDamagesExposureAmount: 0,
    },
    sampleAgentCard: {
      title: "Significant Cost Variance: 105% Overrun on Site Earthwork",
      severity: "critical",
      summary:
        "Excavation line item 02-1000 experienced a $42,000 cost overrun after encountering uncompacted fill and subsurface debris requiring offsite disposal.",
      analysis: {
        scheduleImpactDays: 0,
        financialImpactAmount: 42000,
        ldExposureAmount: 0,
        causalChain: [
          "Unmapped urban fill discovered during footing trenching",
          "Environmental testing required special handling and hauling",
          "Exceeded original site earthwork allowance",
        ],
        riskCategory: "financial_overrun",
      },
      recommendedActions: [
        {
          actionId: "act_reallocate_soil_1",
          label: "Reallocate $42,000 from Owner Contingency Allowance",
          type: "REALLOCATE_BUDGET",
          estimatedCost: 42000,
          estimatedScheduleImpactDays: 0,
          riskLevel: "low",
        },
      ],
    },
  },

  // 12. INSPECTION_FAILED — Ultrasonic Structural Steel Weld Defect
  {
    id: "eval-012",
    name: "Structural Weld Defect Identified via NDT Inspection",
    eventType: "INSPECTION_FAILED",
    inputPayload: {
      inspectionId: "insp_weld_ndt",
      inspectionType: "Ultrasonic Weld Testing",
      inspector: "Special Inspection Agency",
      result: "failed",
      notes: "Lack of fusion detected in column splice welds at Grid B-4",
    },
    mockToolContext: {
      activeTasksCount: 44,
      delayedTasksCount: 2,
      openRfisCount: 2,
      pendingPOsCount: 3,
      totalBudget: 5100000,
      totalActualCost: 2900000,
      estimatedDaysDelay: 6,
      liquidatedDamagesExposureAmount: 9000,
    },
    sampleAgentCard: {
      title:
        "Structural Inspection Failure: Ultrasonic Testing Detects Weld Flaw",
      severity: "high",
      summary:
        "Ultrasonic testing revealed lack of fusion in moment-frame column splices at Grid B-4. Ironworkers must grind out and re-weld before floor decking proceeds.",
      analysis: {
        scheduleImpactDays: 6,
        financialImpactAmount: 9000,
        ldExposureAmount: 9000,
        causalChain: [
          "NDT inspection identified defective penetration welds",
          "Special inspector withheld structural sign-off",
          "Decking installation frozen in affected bays",
        ],
        riskCategory: "quality_compliance",
      },
      recommendedActions: [
        {
          actionId: "act_safety_weld_1",
          label: "Schedule Re-inspection and Non-Destructive Testing",
          type: "SCHEDULE_SAFETY_INSPECTION",
          estimatedCost: 1800,
          estimatedScheduleImpactDays: 0,
          riskLevel: "low",
        },
      ],
    },
  },
];
