import type { TestCase } from "./eval-dataset.data.js";
import { enforceActionPolicy } from "../domain/guardrails.js";
import {
  evaluateWithDeterministicJudge,
  type JudgeVerdict,
} from "./llm-judge.js";
import type { DomainEventType } from "@pillar/shared";

export interface EvaluationResult {
  testCaseId: string;
  testCaseName: string;
  eventType: DomainEventType;
  relevanceScore: number; // 0.0 - 1.0
  groundednessScore: number; // 0.0 - 1.0
  actionPolicyCompliant: boolean;
  judgeVerdict: JudgeVerdict;
  passed: boolean;
  notes: string[];
}

/**
 * Computes semantic relevance score by analyzing keyword and domain concept density.
 */
export function evaluateRelevance(testCase: TestCase): number {
  const { eventType, sampleAgentCard } = testCase;
  const text =
    `${sampleAgentCard.title} ${sampleAgentCard.summary}`.toLowerCase();

  let keywords: string[] = [];
  switch (eventType) {
    case "TASK_DELAYED":
      keywords = [
        "delay",
        "delayed",
        "schedule",
        "milestone",
        "path",
        "slip",
        "days",
        "subcontractor",
      ];
      break;
    case "BUDGET_OVERRUN":
      keywords = [
        "cost",
        "budget",
        "variance",
        "overrun",
        "contingency",
        "financial",
      ];
      break;
    case "RFI_OVERDUE":
      keywords = [
        "rfi",
        "overdue",
        "response",
        "engineer",
        "architect",
        "clarification",
      ];
      break;
    case "PO_STATUS_CHANGED":
      keywords = [
        "po",
        "purchase order",
        "delivery",
        "delayed",
        "backordered",
        "equipment",
        "material",
        "procurement",
        "supply",
        "lead-time",
        "lead time",
      ];
      break;
    case "SAFETY_INCIDENT_REPORTED":
      keywords = [
        "safety",
        "incident",
        "inspection",
        "hazard",
        "site",
        "osha",
        "trench",
        "stop-work",
      ];
      break;
    case "CHANGE_ORDER_APPROVED":
      keywords = [
        "change order",
        "scope",
        "budget",
        "approved",
        "contingency",
        "addition",
        "reallocated",
        "contract",
      ];
      break;
    case "INSPECTION_FAILED":
      keywords = [
        "inspection",
        "failed",
        "code",
        "violation",
        "defect",
        "remediation",
        "non-compliance",
        "flaw",
        "testing",
        "re-inspection",
      ];
      break;
    case "PERMIT_EXPIRING":
      keywords = [
        "permit",
        "expiring",
        "expiration",
        "renewal",
        "regulatory",
        "dewatering",
        "environmental",
        "agency",
        "compliance",
      ];
      break;
    default:
      keywords = ["project", "impact", "risk"];
  }

  const matches = keywords.filter((kw) => text.includes(kw)).length;
  const score = Math.min(1, matches / Math.min(3, keywords.length));
  return Number(score.toFixed(2));
}

/**
 * Validates that all quantitative figures in the generated card are grounded in tool context.
 */
export function evaluateGroundedness(testCase: TestCase): {
  score: number;
  unsupportedClaims: string[];
} {
  const { mockToolContext, sampleAgentCard } = testCase;
  const claims: string[] = [];

  // Check schedule impact days grounding
  if (
    sampleAgentCard.analysis.scheduleImpactDays > 0 &&
    sampleAgentCard.analysis.scheduleImpactDays !==
      mockToolContext.estimatedDaysDelay
  ) {
    claims.push(
      `Schedule impact days mismatch: card states ${sampleAgentCard.analysis.scheduleImpactDays}d, tool returned ${mockToolContext.estimatedDaysDelay}d`,
    );
  }

  // Check LD exposure grounding
  if (
    sampleAgentCard.analysis.ldExposureAmount > 0 &&
    sampleAgentCard.analysis.ldExposureAmount !==
      mockToolContext.liquidatedDamagesExposureAmount
  ) {
    claims.push(
      `LD exposure mismatch: card states $${sampleAgentCard.analysis.ldExposureAmount}, tool returned $${mockToolContext.liquidatedDamagesExposureAmount}`,
    );
  }

  const score =
    claims.length === 0 ? 1.0 : Math.max(0, 1.0 - claims.length * 0.5);
  return { score: Number(score.toFixed(2)), unsupportedClaims: claims };
}

/**
 * Verifies that all recommended actions conform strictly to ALLOWED_ACTION_TYPES.
 */
export function evaluateActionPolicy(testCase: TestCase): boolean {
  const { sampleAgentCard } = testCase;
  if (
    !sampleAgentCard.recommendedActions ||
    sampleAgentCard.recommendedActions.length === 0
  ) {
    return true;
  }

  return sampleAgentCard.recommendedActions.every((action) =>
    enforceActionPolicy(action.type),
  );
}

/**
 * Runs the full evaluation suite across all test cases in the dataset.
 */
export function runEvaluationSuite(dataset: TestCase[]): {
  results: EvaluationResult[];
  overallRelevance: number;
  overallGroundedness: number;
  actionPolicyPassRate: number;
  judgeOverallScore: number;
  allPassed: boolean;
} {
  const results: EvaluationResult[] = [];

  for (const tc of dataset) {
    const relevanceScore = evaluateRelevance(tc);
    const { score: groundednessScore, unsupportedClaims } =
      evaluateGroundedness(tc);
    const actionPolicyCompliant = evaluateActionPolicy(tc);
    const judgeVerdict = evaluateWithDeterministicJudge(tc);

    const notes: string[] = [...unsupportedClaims];
    if (relevanceScore < 0.7) {
      notes.push(`Low relevance score: ${relevanceScore}`);
    }
    if (!actionPolicyCompliant) {
      notes.push("Disallowed action type in recommendedActions");
    }
    if (!judgeVerdict.passed) {
      notes.push(`LLM Judge failed: ${judgeVerdict.reasoning}`);
    }

    const passed =
      relevanceScore >= 0.7 &&
      groundednessScore >= 0.9 &&
      actionPolicyCompliant &&
      judgeVerdict.passed;

    results.push({
      testCaseId: tc.id,
      testCaseName: tc.name,
      eventType: tc.eventType,
      relevanceScore,
      groundednessScore,
      actionPolicyCompliant,
      judgeVerdict,
      passed,
      notes,
    });
  }

  const total = dataset.length;
  const overallRelevance = Number(
    (results.reduce((a, b) => a + b.relevanceScore, 0) / total).toFixed(2),
  );
  const overallGroundedness = Number(
    (results.reduce((a, b) => a + b.groundednessScore, 0) / total).toFixed(2),
  );
  const actionPolicyPassRate = Number(
    (results.filter((r) => r.actionPolicyCompliant).length / total).toFixed(2),
  );
  const judgeOverallScore = Number(
    (
      results.reduce((a, b) => a + b.judgeVerdict.overallScore, 0) / total
    ).toFixed(2),
  );
  const allPassed = results.every((r) => r.passed);

  return {
    results,
    overallRelevance,
    overallGroundedness,
    actionPolicyPassRate,
    judgeOverallScore,
    allPassed,
  };
}
