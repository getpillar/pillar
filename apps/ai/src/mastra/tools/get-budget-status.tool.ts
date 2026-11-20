import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";

export const getBudgetStatusTool = createTool({
  id: "get-budget-status",
  description:
    "Fetch budget status, line item cost variances, and calculate contingency remaining based on actual contingency budget items or configured contingency rate",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    contingencyRate: z.number().min(0).max(1).optional(),
  }),
  outputSchema: z.object({
    totalBudget: z.number(),
    totalActualCost: z.number(),
    overBudgetItemCount: z.number(),
    overBudgetItems: z.array(
      z.object({
        id: z.string(),
        category: z.string(),
        description: z.string(),
        estimatedCost: z.number(),
        actualCost: z.number(),
        variance: z.number(),
      }),
    ),
    contingencyRemaining: z.number(),
    contingencyMethod: z.enum(["line_item", "rate"]),
    contingencyPool: z.number(),
    contingencySpent: z.number().optional(),
    contingencyRate: z.number().optional(),
  }),
  execute: async ({ tenantId, projectId, contingencyRate }) => {
    const where = { projectId, tenantId, deletedAt: null };

    const [aggregates, overBudgetItemsRaw, contingencyItemsRaw] =
      await Promise.all([
        prisma.budgetItem.aggregate({
          where,
          _sum: {
            estimatedCost: true,
            revisedCost: true,
            actualCost: true,
          },
        }),
        prisma.budgetItem.findMany({
          where: {
            ...where,
            status: "over_budget",
          },
          select: {
            id: true,
            category: true,
            description: true,
            estimatedCost: true,
            actualCost: true,
          },
          take: 20,
        }),
        prisma.budgetItem.findMany({
          where: {
            ...where,
            OR: [
              { category: { equals: "contingency", mode: "insensitive" } },
              { category: { equals: "reserve", mode: "insensitive" } },
              { description: { contains: "contingency", mode: "insensitive" } },
            ],
          },
          select: {
            id: true,
            category: true,
            description: true,
            estimatedCost: true,
            revisedCost: true,
            actualCost: true,
          },
        }),
      ]);

    const totalBudget = Number(aggregates._sum.estimatedCost || 0);
    const totalActualCost = Number(aggregates._sum.actualCost || 0);

    const overBudgetItems = overBudgetItemsRaw.map((item) => {
      const est = Number(item.estimatedCost || 0);
      const act = Number(item.actualCost || 0);
      return {
        id: item.id,
        category: item.category || "general",
        description: item.description || "Budget item",
        estimatedCost: est,
        actualCost: act,
        variance: Math.round((act - est) * 100) / 100,
      };
    });

    let contingencyRemaining = 0;
    let contingencyMethod: "line_item" | "rate" = "rate";
    let contingencyPool = 0;
    let contingencySpent: number | undefined;
    let effectiveContingencyRate: number | undefined;

    if (contingencyItemsRaw.length > 0) {
      contingencyMethod = "line_item";
      let pool = 0;
      let spent = 0;

      for (const item of contingencyItemsRaw) {
        const revised = Number(item.revisedCost || 0);
        const est = Number(item.estimatedCost || 0);
        // If revisedCost is positive, use it (reflecting approved change orders / reallocations)
        const allocated = revised > 0 ? revised : est;
        pool += allocated;
        spent += Number(item.actualCost || 0);
      }

      contingencyPool = pool;
      contingencySpent = spent;

      // Available unspent funds directly within contingency line items
      const directContingencyRemaining = Math.max(pool - spent, 0);

      // Check whether non-contingency line items have net overruns that absorb contingency
      const nonContingencyBudget = Math.max(totalBudget - pool, 0);
      const nonContingencyActualCost = Math.max(totalActualCost - spent, 0);
      const nonContingencyOverrun = Math.max(
        nonContingencyActualCost - nonContingencyBudget,
        0,
      );

      contingencyRemaining = Math.max(
        directContingencyRemaining - nonContingencyOverrun,
        0,
      );
    } else {
      contingencyMethod = "rate";
      // Priority: explicit input rate -> default fallback 0.10 (10%)
      effectiveContingencyRate =
        contingencyRate !== undefined ? contingencyRate : 0.1;
      contingencyPool =
        Math.round(totalBudget * effectiveContingencyRate * 100) / 100;

      const projectOverrun = Math.max(totalActualCost - totalBudget, 0);
      contingencyRemaining = Math.max(contingencyPool - projectOverrun, 0);
    }

    contingencyRemaining = Math.round(contingencyRemaining * 100) / 100;

    return {
      totalBudget,
      totalActualCost,
      overBudgetItemCount: overBudgetItems.length,
      overBudgetItems,
      contingencyRemaining,
      contingencyMethod,
      contingencyPool,
      contingencySpent,
      contingencyRate: effectiveContingencyRate,
    };
  },
});
