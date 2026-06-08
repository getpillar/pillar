import type { FastifyPluginAsync } from "fastify";

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /api/v1/analytics/summary
   *
   * Cross-project financial analytics for the current tenant.
   * Returns aggregate budget/spend data, per-project breakdown,
   * expense category distribution, and recent expense activity.
   */
  fastify.get("/summary", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    // Parallel data fetch — single round-trip per query using database aggregates
    const [
      projects,
      projectBudgetStats,
      budgetStatusRaw,
      budgetCategoryRaw,
      expenses,
      recentExpenses,
    ] = await Promise.all([
      // All projects for this tenant
      fastify.prisma.project.findMany({
        where: { tenantId },
        select: {
          id: true,
          name: true,
          status: true,
          budget: true,
          _count: { select: { tasks: true } },
        },
        orderBy: { createdAt: "desc" },
      }),

      // Aggregate budget by project
      fastify.prisma.budgetItem.groupBy({
        by: ["projectId"],
        where: { tenantId },
        _sum: { estimatedCost: true, actualCost: true },
      }),

      // Aggregate budget items by status
      fastify.prisma.budgetItem.groupBy({
        by: ["status"],
        where: { tenantId },
        _count: true,
      }),

      // Aggregate budget items by category
      fastify.prisma.budgetItem.groupBy({
        by: ["category"],
        where: { tenantId },
        _sum: { estimatedCost: true, actualCost: true },
      }),

      // Aggregate expenses across all projects
      fastify.prisma.expense.groupBy({
        by: ["category"],
        where: { tenantId },
        _sum: { amount: true },
        _count: true,
      }),

      // Last 10 expenses for the activity feed
      fastify.prisma.expense.findMany({
        where: { tenantId },
        select: {
          id: true,
          description: true,
          amount: true,
          category: true,
          expenseDate: true,
          vendor: true,
          project: { select: { name: true } },
        },
        orderBy: { expenseDate: "desc" },
        take: 10,
      }),
    ]);

    // ── Compute aggregates ──────────────────────────────────────────

    // Per-project budget summary
    const projectSummaries = projects.map((project) => {
      const stats = projectBudgetStats.find(s => s.projectId === project.id);
      const estimated = Number(stats?._sum?.estimatedCost || 0);
      const actual = Number(stats?._sum?.actualCost || 0);
      const projectBudget = Number(project.budget) || estimated;

      return {
        id: project.id,
        name: project.name,
        status: project.status,
        budget: projectBudget,
        estimated,
        actual,
        variance: estimated - actual,
        utilization:
          projectBudget > 0 ? Math.round((actual / projectBudget) * 100) : 0,
        taskCount: project._count.tasks,
      };
    });

    // Totals
    const totalBudget = projectSummaries.reduce((s, p) => s + p.budget, 0);
    const totalEstimated = projectSummaries.reduce(
      (s, p) => s + p.estimated,
      0,
    );
    const totalActual = projectSummaries.reduce((s, p) => s + p.actual, 0);

    // Expense by category
    const expenseByCategory = expenses.map((e) => ({
      category: e.category,
      total: Number(e._sum.amount) || 0,
      count: e._count,
    }));

    // Budget item status distribution
    const budgetStatusCounts = {
      pending: budgetStatusRaw.find(s => s.status === "pending")?._count || 0,
      approved: budgetStatusRaw.find(s => s.status === "approved")?._count || 0,
      paid: budgetStatusRaw.find(s => s.status === "paid")?._count || 0,
    };

    // Budget by category (across all projects)
    const budgetByCategory = budgetCategoryRaw.map(item => ({
      category: item.category,
      estimated: Number(item._sum?.estimatedCost || 0),
      actual: Number(item._sum?.actualCost || 0),
      variance: Number(item._sum?.estimatedCost || 0) - Number(item._sum?.actualCost || 0),
    }));

    // Over-budget projects
    const overBudgetProjects = projectSummaries.filter(
      (p) => p.actual > p.budget && p.budget > 0,
    );

    return reply.send({
      success: true,
      data: {
        overview: {
          totalProjects: projects.length,
          activeProjects: projects.filter((p) => p.status === "active").length,
          totalBudget,
          totalEstimated,
          totalActual,
          totalVariance: totalEstimated - totalActual,
          overallUtilization:
            totalBudget > 0 ? Math.round((totalActual / totalBudget) * 100) : 0,
          overBudgetCount: overBudgetProjects.length,
        },
        projectBreakdown: projectSummaries,
        expenseByCategory,
        budgetByCategory,
        budgetStatusCounts,
        recentExpenses: recentExpenses.map((e) => ({
          id: e.id,
          description: e.description,
          amount: Number(e.amount),
          category: e.category,
          date: e.expenseDate.toISOString().split("T")[0],
          vendor: e.vendor,
          projectName: e.project.name,
        })),
      },
    });
  });
};
