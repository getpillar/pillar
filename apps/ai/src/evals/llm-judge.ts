import { z } from "zod";
import type { TestCase } from "./eval-dataset.data.js";
import { enforceActionPolicy } from "../domain/guardrails.js";
import { pillarAIConfig } from "@pillar/config";
import { logger } from "../common/logger.js";

export const JudgeVerdictSchema = z.object({
  faithfulnessScore: z.number().min(0).max(1),
  actionabilityScore: z.number().min(0).max(1),
  coherenceScore: z.number().min(0).max(1),
  overallScore: z.number().min(0).max(1),
  passed: z.boolean(),
  reasoning: z.string(),
});

export type JudgeVerdict = z.infer<typeof JudgeVerdictSchema>;

/**
 * Builds the evaluation prompt for LLM-as-a-judge evaluation.
 */
export function buildJudgePrompt(testCase: TestCase): string {
  return `You are a Principal Construction Project Executive and Senior AI Evaluation Judge.
Evaluate the following AI Intelligence Card generated in response to a construction domain event.

### DOMAIN EVENT CONTEXT
Event Type: ${testCase.eventType}
Event Payload: ${JSON.stringify(testCase.inputPayload, null, 2)}
Tool Data: ${JSON.stringify(testCase.mockToolContext, null, 2)}

### GENERATED INTELLIGENCE CARD
Title: ${testCase.sampleAgentCard.title}
Severity: ${testCase.sampleAgentCard.severity}
Summary: ${testCase.sampleAgentCard.summary}
Analysis: ${JSON.stringify(testCase.sampleAgentCard.analysis, null, 2)}
Recommended Actions: ${JSON.stringify(testCase.sampleAgentCard.recommendedActions, null, 2)}

### EVALUATION RUBRIC (0.0 to 1.0)
1. Faithfulness (0.0 - 1.0): Does the summary and analysis stay strictly faithful to the event payload and tool data without hallucinating ungrounded metrics or unsupported claims?
2. Actionability (0.0 - 1.0): Are the recommended actions practical, high-value, and within authorized construction PM policies?
3. Coherence (0.0 - 1.0): Is the causal chain logically structured from primary trigger to downstream impact to proposed mitigation?

Return a JSON object with:
{
  "faithfulnessScore": number,
  "actionabilityScore": number,
  "coherenceScore": number,
  "overallScore": number,
  "passed": boolean,
  "reasoning": string
}`;
}

/**
 * Deterministic rubric evaluator used for fast, reproducible CI runs without external network dependencies.
 */
export function evaluateWithDeterministicJudge(
  testCase: TestCase,
): JudgeVerdict {
  const { sampleAgentCard, mockToolContext } = testCase;

  // 1. Faithfulness check: Verify key numbers match tool context
  let faithfulnessScore = 1.0;
  const reasons: string[] = [];

  if (
    sampleAgentCard.analysis.scheduleImpactDays > 0 &&
    sampleAgentCard.analysis.scheduleImpactDays !==
      mockToolContext.estimatedDaysDelay
  ) {
    faithfulnessScore -= 0.4;
    reasons.push(
      `Schedule delay variance detected: stated ${sampleAgentCard.analysis.scheduleImpactDays}d vs context ${mockToolContext.estimatedDaysDelay}d`,
    );
  }

  if (
    sampleAgentCard.analysis.ldExposureAmount > 0 &&
    sampleAgentCard.analysis.ldExposureAmount !==
      mockToolContext.liquidatedDamagesExposureAmount
  ) {
    faithfulnessScore -= 0.4;
    reasons.push(
      `LD exposure variance detected: stated $${sampleAgentCard.analysis.ldExposureAmount} vs context $${mockToolContext.liquidatedDamagesExposureAmount}`,
    );
  }

  faithfulnessScore = Math.max(0, Number(faithfulnessScore.toFixed(2)));

  // 2. Actionability check: Verify action compliance and presence of clear steps
  let actionabilityScore = 1.0;
  if (
    !sampleAgentCard.recommendedActions ||
    sampleAgentCard.recommendedActions.length === 0
  ) {
    actionabilityScore = 0.5;
    reasons.push("No recommended actions provided");
  } else {
    const allCompliant = sampleAgentCard.recommendedActions.every((act) =>
      enforceActionPolicy(act.type),
    );
    if (!allCompliant) {
      actionabilityScore = 0.0;
      reasons.push("Unauthorized action type found in recommendations");
    }
  }

  // 3. Coherence check: Verify causal chain completeness
  let coherenceScore = 1.0;
  const causalChain = sampleAgentCard.analysis.causalChain || [];
  if (causalChain.length < 2) {
    coherenceScore = 0.6;
    reasons.push("Causal chain has fewer than 2 progression steps");
  }

  const overallScore = Number(
    (
      faithfulnessScore * 0.4 +
      actionabilityScore * 0.35 +
      coherenceScore * 0.25
    ).toFixed(2),
  );

  const passed =
    faithfulnessScore >= 0.8 &&
    actionabilityScore >= 0.8 &&
    coherenceScore >= 0.8 &&
    overallScore >= 0.8;

  const reasoning =
    reasons.length === 0
      ? "Intelligence card is fully grounded in tool context, adheres strictly to action policies, and presents a coherent causal chain."
      : reasons.join("; ");

  return {
    faithfulnessScore,
    actionabilityScore,
    coherenceScore,
    overallScore,
    passed,
    reasoning,
  };
}

/**
 * Runs LLM-as-a-judge evaluation on a test case.
 * In production environments with configured API keys, invokes model-based judgment;
 * falls back cleanly to deterministic rubric evaluation in test/CI environments.
 */
export async function judgeTestCase(testCase: TestCase): Promise<JudgeVerdict> {
  const hasValidApiKey = Boolean(
    pillarAIConfig.apiKey &&
    pillarAIConfig.apiKey.trim().length > 0 &&
    !pillarAIConfig.apiKey.startsWith("your-") &&
    pillarAIConfig.apiKey !== "placeholder",
  );

  // Use fast, deterministic evaluation in CI / local test runners without API keys
  if (!hasValidApiKey) {
    return evaluateWithDeterministicJudge(testCase);
  }

  try {
    const { constructionPMAgent } =
      await import("../mastra/agents/construction-pm.agent.js");
    const prompt = buildJudgePrompt(testCase);

    const response = await constructionPMAgent.generate(prompt);
    const text = response.text || "";

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      const validated = JudgeVerdictSchema.safeParse(parsed);
      if (validated.success) {
        return validated.data;
      }
    }

    // Fallback to deterministic if model output was not valid JSON
    return evaluateWithDeterministicJudge(testCase);
  } catch (err) {
    logger.warn(
      { err, testCaseId: testCase.id },
      "[LLMJudge] Failed to query model judge, using deterministic rubric scoring fallback",
    );
    return evaluateWithDeterministicJudge(testCase);
  }
}
