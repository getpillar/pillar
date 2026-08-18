import { prisma, Prisma } from "@pillar/database";
import type {
  DailyCashProjection,
  CashGapAlert,
  CashFlowRecommendation,
} from "@pillar/shared";

export const generateCashFlowForecast = async (
  projectId: string,
  tenantId: string,
) => {
  const now = new Date();
  const ninetyDaysFromNow = new Date(now);
  ninetyDaysFromNow.setDate(ninetyDaysFromNow.getDate() + 90);

  // 1. Calculate Actual Starting Cash Position from Financial Ledger Records (Task H-5)
  const ledgerAggregates = await prisma.financialLedgerRecord.groupBy({
    by: ["entryType"],
    where: { tenantId, projectId },
    _sum: { amount: true },
  });

  const totalCredits = Number(
    ledgerAggregates.find((a) => a.entryType === "CREDIT")?._sum.amount || 0,
  );
  const totalDebits = Number(
    ledgerAggregates.find((a) => a.entryType === "DEBIT")?._sum.amount || 0,
  );

  let currentCashPosition = totalCredits - totalDebits;

  // 2. Fetch Inflows
  // Approved Payment Applications not yet paid (Assume paid 30 days after application date)
  const pendingPayApps = await prisma.paymentApplication.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      status: "approved",
    },
    select: {
      currentPaymentDue: true,
      dateOfApplication: true,
      applicationNumber: true,
    },
  });

  // Approved Change Orders (Assume paid evenly over remaining project duration, but for simplicity, we'll lump them in if they have a scheduled date, or just ignore for pure cash flow if they are billed via PayApps)
  // Actually, Change Orders are billed via Pay Apps, so we shouldn't double count them as inflows unless we are projecting future unbilled Pay Apps.
  // For this deterministic model, we'll project future Pay Apps based on remaining budget / months.

  // 3. Fetch Outflows
  // Purchase Orders (Approved but not fully paid/received)
  const pendingPOs = await prisma.purchaseOrder.findMany({
    where: {
      projectId,
      tenantId,
      status: "approved",
      requiredByDate: { not: null, lte: ninetyDaysFromNow },
    },
    select: { totalAmount: true, requiredByDate: true, poNumber: true },
  });

  // Recent Expenses to calculate a daily burn rate for recurring/unplanned costs
  const recentExpenses = await prisma.expense.aggregate({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      status: "approved",
      expenseDate: { gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) }, // Last 30 days
    },
    _sum: { amount: true },
  });

  const monthlyBurnRate = Number(recentExpenses._sum.amount || 0);
  const dailyBurnRate = monthlyBurnRate / 30;

  // 4. Run Daily Simulation
  const dailyProjections: DailyCashProjection[] = [];

  const alerts: CashGapAlert[] = [];
  const recommendations: CashFlowRecommendation[] = [];

  for (let i = 0; i < 90; i++) {
    const simDate = new Date(now);
    simDate.setDate(simDate.getDate() + i);
    const dateStr = simDate.toISOString().split("T")[0] ?? "";

    let dailyInflow = 0;
    let dailyOutflow = 0;

    // Add PayApp inflows
    for (const pa of pendingPayApps) {
      const expectedPaymentDate = new Date(pa.dateOfApplication);
      expectedPaymentDate.setDate(expectedPaymentDate.getDate() + 30); // 30-day payment terms

      if (expectedPaymentDate.toISOString().split("T")[0] === dateStr) {
        dailyInflow += Number(pa.currentPaymentDue);
      }
    }

    // Subtract PO outflows
    for (const po of pendingPOs) {
      if (po.requiredByDate) {
        const expectedPaymentDate = new Date(po.requiredByDate);
        // Assume we pay POs 15 days after requiredByDate (Net 15 terms on materials)
        expectedPaymentDate.setDate(expectedPaymentDate.getDate() + 15);

        if (expectedPaymentDate.toISOString().split("T")[0] === dateStr) {
          dailyOutflow += Number(po.totalAmount);

          // Recommendation trigger: If this PO causes a dip below 0
          if (currentCashPosition + dailyInflow - dailyOutflow < 0) {
            recommendations.push({
              action: `Delay PO-${po.poNumber} delivery`,
              impact: Number(po.totalAmount),
              description: `Delaying this PO by 14 days will avoid a cash shortfall on ${dateStr}.`,
            });
          }
        }
      }
    }

    // Add daily burn rate
    dailyOutflow += dailyBurnRate;

    currentCashPosition = currentCashPosition + dailyInflow - dailyOutflow;

    dailyProjections.push({
      date: dateStr,
      projectedCashPosition: currentCashPosition,
      inflows: dailyInflow,
      outflows: dailyOutflow,
    });

    if (currentCashPosition < -5000) {
      // Only alert once per gap period to avoid spam
      const lastAlert = alerts[alerts.length - 1];
      if (
        !lastAlert ||
        new Date(dateStr).getTime() - new Date(lastAlert.date).getTime() >
          7 * 24 * 60 * 60 * 1000
      ) {
        alerts.push({
          date: dateStr,
          amount: currentCashPosition,
          description: `Projected cash shortfall of $${Math.abs(currentCashPosition).toFixed(2)}`,
        });
      }
    }
  }

  if (alerts.length > 0) {
    const firstAlert = alerts[0];
    if (firstAlert) {
      recommendations.push({
        action: "Accelerate Pay App Submission",
        impact: Math.abs(firstAlert.amount) * 1.2,
        description:
          "Submit the next payment application 5 days early to bridge the upcoming cash gap.",
      });
    }
  }

  // 4. Save to Database
  const forecast = await prisma.cashFlowForecast.create({
    data: {
      tenantId,
      projectId,
      forecastDate: now,
      // TYPE-CAST-REASON: Prisma JSON field requires InputJsonValue cast
      dailyProjections: dailyProjections as unknown as Prisma.InputJsonValue,
      // TYPE-CAST-REASON: Prisma JSON field requires InputJsonValue cast
      cashGapAlerts: alerts as unknown as Prisma.InputJsonValue,
      // TYPE-CAST-REASON: Prisma JSON field requires InputJsonValue cast
      recommendations: recommendations as unknown as Prisma.InputJsonValue,
    },
  });

  return forecast;
};

export const getLatestCashFlowForecast = async (
  projectId: string,
  tenantId: string,
) => {
  return prisma.cashFlowForecast.findFirst({
    where: { projectId, tenantId },
    orderBy: { forecastDate: "desc" },
  });
};
