import { describe, it, expect } from "vitest";
import { EVALUATION_DATASET } from "../evals/eval-dataset.data.js";
import {
  evaluateRelevance,
  evaluateGroundedness,
  evaluateActionPolicy,
  runEvaluationSuite,
} from "../evals/evaluator.js";

describe("PillarAI Quality Evaluation Suite", () => {
  it("should achieve high relevance scores across domain event test cases", () => {
    for (const testCase of EVALUATION_DATASET) {
      const relevance = evaluateRelevance(testCase);
      expect(relevance).toBeGreaterThanOrEqual(0.7);
    }
  });

  it("should achieve 100% groundedness score with zero hallucinated figures", () => {
    for (const testCase of EVALUATION_DATASET) {
      const { score, unsupportedClaims } = evaluateGroundedness(testCase);
      expect(score).toBe(1.0);
      expect(unsupportedClaims).toHaveLength(0);
    }
  });

  it("should strictly adhere to allowed action policy types", () => {
    for (const testCase of EVALUATION_DATASET) {
      const compliant = evaluateActionPolicy(testCase);
      expect(compliant).toBe(true);
    }
  });

  it("should pass the full evaluation suite with zero quality regressions", () => {
    const summary = runEvaluationSuite(EVALUATION_DATASET);

    expect(summary.allPassed).toBe(true);
    expect(summary.overallRelevance).toBeGreaterThanOrEqual(0.8);
    expect(summary.overallGroundedness).toBe(1.0);
    expect(summary.actionPolicyPassRate).toBe(1.0);
  });
});
