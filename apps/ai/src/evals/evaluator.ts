import type { TestCase } from "./eval-dataset.data.js";
import { enforceActionPolicy } from "../domain/guardrails.js";

export interface EvaluationResult {
  testCaseId: string;
  testCaseName: string;
  relevanceScore: number; // 0.0 - 1.0
  groundednessScore: number; // 0.0 - 1.0
  actionPolicyCompliant: boolean;
  passed: boolean;
  notes: string[];
}

export function evaluateRelevance(testCase: TestCase): number {
  const { eventType, sampleAgentCard } = testCase;
  const text =
    `${sampleAgentCard.title} ${sampleAgentCard.summary}`.toLowerCase();

  let keywords: string[] = [];
  switch (eventType) {
    case "TASK_DELAYED":
      keywords = ["delay", "schedule", "milestone", "path", "slip", "days"];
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
    case "SAFETY_INCIDENT_REPORTED":
      keywords = ["safety", "incident", "inspection", "hazard", "site", "osha"];
      break;
    default:
      keywords = ["project", "impact", "risk"];
  }

  const matches = keywords.filter((kw) => text.includes(kw)).length;
  const score = Math.min(1, matches / Math.min(3, keywords.length));
  return Number(score.toFixed(2));
}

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

export function runEvaluationSuite(dataset: TestCase[]): {
  results: EvaluationResult[];
  overallRelevance: number;
  overallGroundedness: number;
  actionPolicyPassRate: number;
  allPassed: boolean;
} {
  const results: EvaluationResult[] = [];

  for (const tc of dataset) {
    const relevanceScore = evaluateRelevance(tc);
    const { score: groundednessScore, unsupportedClaims } =
      evaluateGroundedness(tc);
    const actionPolicyCompliant = evaluateActionPolicy(tc);

    const notes: string[] = [...unsupportedClaims];
    if (relevanceScore < 0.7) {
      notes.push(`Low relevance score: ${relevanceScore}`);
    }
    if (!actionPolicyCompliant) {
      notes.push("Disallowed action type in recommendedActions");
    }

    const passed =
      relevanceScore >= 0.7 &&
      groundednessScore >= 0.9 &&
      actionPolicyCompliant;

    results.push({
      testCaseId: tc.id,
      testCaseName: tc.name,
      relevanceScore,
      groundednessScore,
      actionPolicyCompliant,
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
  const allPassed = results.every((r) => r.passed);

  return {
    results,
    overallRelevance,
    overallGroundedness,
    actionPolicyPassRate,
    allPassed,
  };
}
