import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { tenantContext } from "@pillar/database";
import { searchDocumentVectors } from "../../domain/embedding.service.js";
import { traceAsync } from "../../common/tracer.js";

const DocumentSearchResultSchema = z.object({
  documentId: z.string(),
  documentName: z.string(),
  documentType: z.string(),
  chunkIndex: z.number(),
  content: z.string(),
  score: z.number(),
});

export const searchDocumentsTool = createTool({
  id: "search-documents",
  description:
    "Search project construction specifications, contracts, submittals, and blueprints using semantic vector search to find relevant clauses, design parameters, and compliance terms.",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid().optional(),
    query: z
      .string()
      .min(1, "Search query cannot be empty")
      .describe(
        "Natural language query describing what document clause or specification term to find",
      ),
    documentType: z
      .enum(["contract", "spec", "submittal", "blueprint", "general", "all"])
      .default("all")
      .optional(),
    limit: z.number().int().min(1).max(20).default(5).optional(),
  }),
  outputSchema: z.object({
    query: z.string(),
    totalResults: z.number(),
    results: z.array(DocumentSearchResultSchema),
  }),
  execute: async ({ tenantId, projectId, query, documentType, limit }) => {
    return traceAsync(
      {
        name: "tool-search-documents",
        attributes: {
          tenantId,
          projectId: projectId || "none",
          query,
          documentType: documentType || "all",
        },
      },
      async (span) => {
        const allowedProjectIds = tenantContext.getStore()?.allowedProjectIds;

        const results = await searchDocumentVectors({
          tenantId,
          projectId,
          allowedProjectIds,
          query,
          documentType,
          limit: limit || 5,
        });

        span.attributes.totalResults = results.length;

        return {
          query,
          totalResults: results.length,
          results,
        };
      },
    );
  },
});
