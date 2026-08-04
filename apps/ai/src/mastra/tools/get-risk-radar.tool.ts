import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";

export const getRiskRadarTool = createTool({
  id: "get-risk-radar",
  description:
    "Fetch latest risk radar snapshot and active risk factors for a project",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
  }),
  outputSchema: z.object({
    overallScore: z.number(),
    trendDirection: z.string(),
    scheduleRiskScore: z.number(),
    financialRiskScore: z.number(),
    safetyRiskScore: z.number(),
    complianceRiskScore: z.number(),
    snapshotDate: z.string().nullable(),
  }),
  execute: async ({ tenantId, projectId }) => {
    const riskScore = await prisma.projectRiskScore.findFirst({
      where: { projectId, tenantId },
      select: {
        overallScore: true,
        trendDirection: true,
        scheduleRiskScore: true,
        financialRiskScore: true,
        safetyRiskScore: true,
        complianceRiskScore: true,
        snapshotDate: true,
      },
      orderBy: { snapshotDate: "desc" },
    });

    if (!riskScore) {
      return {
        overallScore: 0,
        trendDirection: "stable",
        scheduleRiskScore: 0,
        financialRiskScore: 0,
        safetyRiskScore: 0,
        complianceRiskScore: 0,
        snapshotDate: null,
      };
    }

    return {
      overallScore: Number(riskScore.overallScore || 0),
      trendDirection: riskScore.trendDirection || "stable",
      scheduleRiskScore: Number(riskScore.scheduleRiskScore || 0),
      financialRiskScore: Number(riskScore.financialRiskScore || 0),
      safetyRiskScore: Number(riskScore.safetyRiskScore || 0),
      complianceRiskScore: Number(riskScore.complianceRiskScore || 0),
      snapshotDate: riskScore.snapshotDate
        ? riskScore.snapshotDate.toISOString()
        : null,
    };
  },
});
