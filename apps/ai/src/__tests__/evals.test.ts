import { describe, it, expect } from "vitest";
import { EVALUATION_DATASET } from "../evals/eval-dataset.data.js";
import {
  evaluateRelevance,
  evaluateGroundedness,
  evaluateActionPolicy,
  runEvaluationSuite,
} from "../evals/evaluator.js";
import {
  judgeTestCase,
  evaluateWithDeterministicJudge,
} from "../evals/llm-judge.js";
import type { DomainEventType } from "@pillar/shared";

const ALL_DOMAIN_EVENT_TYPES: DomainEventType[] = [
  "TASK_DELAYED",
  "PO_STATUS_CHANGED",
  "BUDGET_OVERRUN",
  "RFI_OVERDUE",
  "SAFETY_INCIDENT_REPORTED",
  "CHANGE_ORDER_APPROVED",
  "INSPECTION_FAILED",
  "PERMIT_EXPIRING",
];

describe("PillarAI Quality Evaluation Suite (Phase 3 Task 3.1)", () => {
  it("should contain 10+ diverse test cases covering all 8 domain event types", () => {
    expect(EVALUATION_DATASET.length).toBeGreaterThanOrEqual(10);
    expect(EVALUATION_DATASET).toHaveLength(12);

    const representedEventTypes = new Set(
      EVALUATION_DATASET.map((tc) => tc.eventType),
    );

    for (const eventType of ALL_DOMAIN_EVENT_TYPES) {
      expect(
        representedEventTypes.has(eventType),
        `Event type ${eventType} must be represented in evaluation dataset`,
      ).toBe(true);
    }
  });

  it("should achieve high relevance scores across all 12 domain event test cases", () => {
    for (const testCase of EVALUATION_DATASET) {
      const relevance = evaluateRelevance(testCase);
      expect(
        relevance,
        `Test case ${testCase.id} (${testCase.eventType}) failed relevance threshold`,
      ).toBeGreaterThanOrEqual(0.7);
    }
  });

  it("should achieve 100% groundedness score with zero hallucinated figures", () => {
    for (const testCase of EVALUATION_DATASET) {
      const { score, unsupportedClaims } = evaluateGroundedness(testCase);
      expect(
        score,
        `Test case ${testCase.id} had ungrounded claims: ${unsupportedClaims.join(", ")}`,
      ).toBe(1.0);
      expect(unsupportedClaims).toHaveLength(0);
    }
  });

  it("should strictly adhere to allowed action policy types", () => {
    for (const testCase of EVALUATION_DATASET) {
      const compliant = evaluateActionPolicy(testCase);
      expect(
        compliant,
        `Test case ${testCase.id} used an unauthorized action type`,
      ).toBe(true);
    }
  });

  it("should pass LLM-as-a-judge rubric scoring across all test cases", async () => {
    for (const testCase of EVALUATION_DATASET) {
      const verdict = await judgeTestCase(testCase);

      expect(verdict.faithfulnessScore).toBeGreaterThanOrEqual(0.8);
      expect(verdict.actionabilityScore).toBeGreaterThanOrEqual(0.8);
      expect(verdict.coherenceScore).toBeGreaterThanOrEqual(0.8);
      expect(verdict.overallScore).toBeGreaterThanOrEqual(0.8);
      expect(verdict.passed).toBe(true);
      expect(verdict.reasoning.length).toBeGreaterThan(0);
    }
  });

  it("should detect and penalize ungrounded metrics with deterministic judge", () => {
    const corruptedCase = {
      ...EVALUATION_DATASET[0]!,
      sampleAgentCard: {
        ...EVALUATION_DATASET[0]!.sampleAgentCard,
        analysis: {
          ...EVALUATION_DATASET[0]!.sampleAgentCard.analysis,
          scheduleImpactDays: 999, // Hallucinated delay (context is 12)
          ldExposureAmount: 500000, // Hallucinated LD (context is 18000)
        },
      },
    };

    const verdict = evaluateWithDeterministicJudge(corruptedCase);
    expect(verdict.passed).toBe(false);
    expect(verdict.faithfulnessScore).toBeLessThan(0.5);
    expect(verdict.reasoning).toContain("Schedule delay variance detected");
    expect(verdict.reasoning).toContain("LD exposure variance detected");
  });

  it("should pass the full evaluation suite with zero quality regressions", () => {
    const summary = runEvaluationSuite(EVALUATION_DATASET);

    expect(summary.allPassed).toBe(true);
    expect(summary.results).toHaveLength(12);
    expect(summary.overallRelevance).toBeGreaterThanOrEqual(0.8);
    expect(summary.overallGroundedness).toBe(1.0);
    expect(summary.actionPolicyPassRate).toBe(1.0);
    expect(summary.judgeOverallScore).toBeGreaterThanOrEqual(0.85);
  });
});
