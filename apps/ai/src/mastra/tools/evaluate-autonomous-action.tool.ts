import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { evaluateAndProcessAutonomousAction } from "../../domain/autonomous-approval.service.js";
import { traceAsync } from "../../common/tracer.js";

export const evaluateAutonomousActionTool = createTool({
  id: "evaluate-autonomous-action",
  description:
    "Evaluate and process high-impact autonomous actions through human-in-the-loop approval workflows, enforcing safety thresholds for cost, schedule, and risk.",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    actionType: z.enum([
      "EXPEDITE_PO",
      "RESEQUENCE_SCHEDULE",
      "REALLOCATE_BUDGET",
      "REQUEST_RFI_ESCALATION",
      "SCHEDULE_SAFETY_INSPECTION",
    ]),
    label: z.string().describe("Human-readable label for the intended action"),
    estimatedCost: z.number().optional().describe("Estimated cost in USD"),
    estimatedScheduleImpactDays: z
      .number()
      .optional()
      .describe("Estimated schedule delay or acceleration in days"),
    riskLevel: z
      .enum(["critical", "high", "medium", "low", "info"])
      .optional()
      .describe("Risk classification level"),
    payload: z
      .record(z.unknown())
      .optional()
      .describe("Action specific payload attributes (e.g. taskId, poId)"),
    autoExecuteIfLowRisk: z
      .boolean()
      .optional()
      .describe(
        "If true, auto-executes actions that do not exceed safety limits",
      ),
  }),

  outputSchema: z.object({
    requiresApproval: z.boolean(),
    cardId: z.string().nullable(),
    actionStatus: z.enum(["executed", "pending_review", "rejected"]),
    executionSummary: z.string(),
  }),
  execute: async ({
    tenantId,
    projectId,
    actionType,
    label,
    estimatedCost = 0,
    estimatedScheduleImpactDays = 0,
    riskLevel = "medium",
    payload = {},
    autoExecuteIfLowRisk = true,
  }) => {
    return traceAsync(
      {
        name: "tool-evaluate-autonomous-action",
        attributes: {
          tenantId,
          projectId,
          actionType,
          riskLevel,
        },
      },
      async (span) => {
        const result = await evaluateAndProcessAutonomousAction({
          tenantId,
          projectId,
          action: {
            label,
            type: actionType,
            estimatedCost,
            estimatedScheduleImpactDays,
            riskLevel,
            payload,
          },
          autoExecuteIfLowRisk,
        });

        span.attributes.requiresApproval = result.requiresApproval;
        span.attributes.actionStatus = result.actionStatus;

        return result;
      },
    );
  },
});
