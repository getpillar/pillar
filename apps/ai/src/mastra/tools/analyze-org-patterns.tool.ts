import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import {
  recordOrgPattern,
  getOrgPatterns,
  deleteOrgPattern,
  type OrgPatternCategory,
} from "../../domain/org-learning.service.js";
import { traceAsync } from "../../common/tracer.js";

const OrgPatternItemSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  category: z.enum([
    "subcontractor_performance",
    "weather_sensitivity",
    "change_order_risk",
    "submittal_delay",
    "general_pattern",
  ]),
  patternKey: z.string(),
  insight: z.string(),
  confidenceScore: z.number(),
  observedCount: z.number(),
  affectedProjectsCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const analyzeOrgPatternsTool = createTool({
  id: "analyze-org-patterns",
  description:
    "Query or record tenant-wide organizational learning patterns (subcontractor reliability trends, weather delay sensitivities, change order risk patterns) across all projects for a tenant.",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    action: z.enum(["get", "record", "delete"]),
    category: z
      .enum([
        "subcontractor_performance",
        "weather_sensitivity",
        "change_order_risk",
        "submittal_delay",
        "general_pattern",
      ])
      .optional(),
    patternKey: z
      .string()
      .optional()
      .describe("Name or title of organizational pattern when recording"),
    insight: z
      .string()
      .optional()
      .describe("Detailed insight or baseline rule discovered across projects"),
    confidenceScore: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Confidence score between 0.0 and 1.0"),
    observedCount: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Number of times this pattern has been observed"),
    affectedProjectsCount: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Number of tenant projects exhibiting this pattern"),
    patternId: z
      .string()
      .optional()
      .describe("Unique patternId required when deleting an org pattern"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    action: z.string(),
    message: z.string(),
    patterns: z.array(OrgPatternItemSchema),
  }),
  execute: async ({
    tenantId,
    action,
    category,
    patternKey,
    insight,
    confidenceScore,
    observedCount,
    affectedProjectsCount,
    patternId,
  }) => {
    return traceAsync(
      {
        name: "tool-analyze-org-patterns",
        attributes: {
          tenantId,
          action,
          category: category || "general_pattern",
        },
      },
      async (span) => {
        if (action === "record") {
          if (!patternKey || !insight) {
            throw new Error(
              "Both 'patternKey' and 'insight' are required when recording an organizational pattern.",
            );
          }
          const saved = await recordOrgPattern({
            tenantId,
            category: (category as OrgPatternCategory) || "general_pattern",
            patternKey,
            insight,
            confidenceScore,
            observedCount,
            affectedProjectsCount,
          });
          span.attributes.patternId = saved.id;
          return {
            success: true,
            action: "record",
            message: `Successfully recorded org pattern '${patternKey}'.`,
            patterns: [saved],
          };
        }

        if (action === "delete") {
          if (!patternId) {
            throw new Error(
              "'patternId' is required when deleting an organizational pattern.",
            );
          }
          const deleted = await deleteOrgPattern(tenantId, patternId);
          return {
            success: deleted,
            action: "delete",
            message: deleted
              ? `Successfully deleted org pattern '${patternId}'.`
              : `Org pattern '${patternId}' not found.`,
            patterns: [],
          };
        }

        const items = await getOrgPatterns(
          tenantId,
          category as OrgPatternCategory,
        );
        return {
          success: true,
          action: "get",
          message: `Retrieved ${items.length} organizational patterns.`,
          patterns: items,
        };
      },
    );
  },
});
