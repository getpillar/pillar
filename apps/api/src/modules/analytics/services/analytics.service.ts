import { prisma } from "@pillar/database";

export const getAnalyticsSummary = async (tenantId: string) => {
  const [
    projects,
    projectBudgetStats,
    budgetStatusRaw,
    budgetCategoryRaw,
    expenses,
    recentExpenses,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { tenantId },
      select: {
        id: true,
        name: true,
        status: true,
        budget: true,
        _count: { select: { tasks: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),

    prisma.budgetItem.groupBy({
      by: ["projectId"],
      where: { tenantId },
      _sum: { estimatedCost: true, actualCost: true },
    }),

    prisma.budgetItem.groupBy({
      by: ["status"],
      where: { tenantId },
      _count: true,
    }),

    prisma.budgetItem.groupBy({
      by: ["category"],
      where: { tenantId },
      _sum: { estimatedCost: true, actualCost: true },
    }),

    prisma.expense.groupBy({
      by: ["category"],
      where: { tenantId },
      _sum: { amount: true },
      _count: true,
    }),

    prisma.expense.findMany({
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

  const projectSummaries = projects.map((project) => {
    const stats = projectBudgetStats.find((s) => s.projectId === project.id);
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

  const totalBudget = projectSummaries.reduce((s, p) => s + p.budget, 0);
  const totalEstimated = projectSummaries.reduce((s, p) => s + p.estimated, 0);
  const totalActual = projectSummaries.reduce((s, p) => s + p.actual, 0);

  const expenseByCategory = expenses.map((e) => ({
    category: e.category,
    total: Number(e._sum.amount) || 0,
    count: e._count,
  }));

  const budgetStatusCounts = {
    pending: budgetStatusRaw.find((s) => s.status === "pending")?._count || 0,
    approved: budgetStatusRaw.find((s) => s.status === "approved")?._count || 0,
    paid: budgetStatusRaw.find((s) => s.status === "paid")?._count || 0,
  };

  const budgetByCategory = budgetCategoryRaw.map((item) => ({
    category: item.category,
    estimated: Number(item._sum?.estimatedCost || 0),
    actual: Number(item._sum?.actualCost || 0),
    variance:
      Number(item._sum?.estimatedCost || 0) -
      Number(item._sum?.actualCost || 0),
  }));

  const overBudgetProjects = projectSummaries.filter(
    (p) => p.actual > p.budget && p.budget > 0,
  );

  return {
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
  };
};
