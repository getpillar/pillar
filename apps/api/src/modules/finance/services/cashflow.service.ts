import { prisma, Prisma } from "@pillar/database";
import { MoneyDecimal, formatMoneyFixed } from "@pillar/shared";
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

  const projectRecord =
    typeof (prisma as { project?: { findFirst?: unknown } }).project
      ?.findFirst === "function"
      ? await prisma.project.findFirst({
          where: { id: projectId, tenantId },
          select: { currency: true },
        })
      : null;
  const projectCurrency =
    projectRecord?.currency?.trim().toUpperCase() || "USD";

  // 1. Calculate Actual Starting Cash Position from Financial Ledger Records (scoped to project currency)
  const ledgerAggregates = await prisma.financialLedgerRecord.groupBy({
    by: ["entryType", "currency"],
    where: { tenantId, projectId, currency: projectCurrency },
    _sum: { amount: true },
  });

  const totalCreditsDec = MoneyDecimal.from(
    ledgerAggregates.find((a) => a.entryType === "CREDIT")?._sum.amount,
  ).round(2);
  const totalDebitsDec = MoneyDecimal.from(
    ledgerAggregates.find((a) => a.entryType === "DEBIT")?._sum.amount,
  ).round(2);

  let currentCashPositionDec = totalCreditsDec.minus(totalDebitsDec).round(2);

  // 2. Fetch Inflows
  // Pending Payment Applications (Approved: Net-30, Submitted: Net-45)
  const pendingPayApps = await prisma.paymentApplication.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      status: { in: ["approved", "submitted"] },
    },
    take: 500,
    select: {
      currentPaymentDue: true,
      dateOfApplication: true,
      applicationNumber: true,
      status: true,
    },
  });

  // 3. Fetch Outflows
  // Purchase Orders (Approved but not fully paid/received) with soft-delete filter
  const pendingPOs = await prisma.purchaseOrder.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      status: "approved",
      requiredByDate: { not: null, lte: ninetyDaysFromNow },
    },
    take: 500,
    select: {
      totalAmount: true,
      requiredByDate: true,
      poNumber: true,
      vendorName: true,
    },
  });

  // Approved unpaid retainage releases within next 90 days
  const pendingRetainageReleases = await prisma.retainageRelease.findMany({
    where: {
      tenantId,
      deletedAt: null,
      status: "approved",
      paidAt: null,
      releaseDate: { lte: ninetyDaysFromNow },
      retainageRecord: {
        projectId,
        deletedAt: null,
      },
    },
    take: 500,
    select: {
      releaseAmount: true,
      releaseDate: true,
      retainageRecordId: true,
    },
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

  const monthlyBurnRateDec = MoneyDecimal.from(
    recentExpenses._sum.amount,
  ).round(2);
  const dailyBurnRateDec = monthlyBurnRateDec.div(30, 6);

  // 4. Run Daily Simulation
  const dailyProjections: DailyCashProjection[] = [];

  const alerts: CashGapAlert[] = [];
  const recommendations: CashFlowRecommendation[] = [];

  for (let i = 0; i < 90; i++) {
    const simDate = new Date(now);
    simDate.setDate(simDate.getDate() + i);
    const dateStr = simDate.toISOString().split("T")[0] ?? "";

    let dailyInflowDec = MoneyDecimal.zero();
    let dailyOutflowDec = MoneyDecimal.zero();

    // Add PayApp inflows (Net 30 for approved, Net 45 for submitted)
    for (const pa of pendingPayApps) {
      const expectedPaymentDate = new Date(pa.dateOfApplication);
      const daysToAdd = pa.status === "approved" ? 30 : 45;
      expectedPaymentDate.setDate(expectedPaymentDate.getDate() + daysToAdd);

      if (expectedPaymentDate.toISOString().split("T")[0] === dateStr) {
        dailyInflowDec = dailyInflowDec.plus(pa.currentPaymentDue);
      }
    }

    // Subtract PO outflows
    for (const po of pendingPOs) {
      if (po.requiredByDate) {
        const expectedPaymentDate = new Date(po.requiredByDate);
        // Assume we pay POs 15 days after requiredByDate (Net 15 terms on materials)
        expectedPaymentDate.setDate(expectedPaymentDate.getDate() + 15);

        if (expectedPaymentDate.toISOString().split("T")[0] === dateStr) {
          const poAmountDec = MoneyDecimal.from(po.totalAmount).round(2);
          dailyOutflowDec = dailyOutflowDec.plus(poAmountDec);

          // Recommendation trigger: If this PO causes a dip below 0
          if (
            currentCashPositionDec
              .plus(dailyInflowDec)
              .minus(dailyOutflowDec)
              .isNegative()
          ) {
            recommendations.push({
              action: `Delay PO-${po.poNumber} delivery`,
              impact: poAmountDec.toNumber(2),
              description: `Delaying PO-${po.poNumber}${po.vendorName ? ` (${po.vendorName})` : ""} by 14 days will avoid a cash shortfall on ${dateStr}.`,
            });
          }
        }
      }
    }

    // Subtract Retainage Release outflows
    for (const rr of pendingRetainageReleases) {
      const releaseDateStr = new Date(rr.releaseDate)
        .toISOString()
        .split("T")[0];
      if (releaseDateStr === dateStr) {
        const releaseAmountDec = MoneyDecimal.from(rr.releaseAmount).round(2);
        dailyOutflowDec = dailyOutflowDec.plus(releaseAmountDec);

        // Recommendation trigger: If retainage disbursement causes shortfall
        if (
          currentCashPositionDec
            .plus(dailyInflowDec)
            .minus(dailyOutflowDec)
            .isNegative()
        ) {
          recommendations.push({
            action: "Align Retainage Disbursement",
            impact: releaseAmountDec.toNumber(2),
            description: `Retainage release of $${formatMoneyFixed(releaseAmountDec, 2)} on ${dateStr} creates a shortfall. Coordinate release with incoming receivables.`,
          });
        }
      }
    }

    // Add daily burn rate
    dailyOutflowDec = dailyOutflowDec.plus(dailyBurnRateDec);

    currentCashPositionDec = currentCashPositionDec
      .plus(dailyInflowDec)
      .minus(dailyOutflowDec)
      .round(2);

    dailyProjections.push({
      date: dateStr,
      projectedCashPosition: currentCashPositionDec.toNumber(2),
      inflows: dailyInflowDec.toNumber(2),
      outflows: dailyOutflowDec.toNumber(2),
    });

    if (currentCashPositionDec.lt(-5000)) {
      // Only alert once per gap period to avoid spam
      const lastAlert = alerts[alerts.length - 1];
      if (
        !lastAlert ||
        new Date(dateStr).getTime() - new Date(lastAlert.date).getTime() >
          7 * 24 * 60 * 60 * 1000
      ) {
        alerts.push({
          date: dateStr,
          amount: currentCashPositionDec.toNumber(2),
          description: `Projected cash shortfall of $${formatMoneyFixed(currentCashPositionDec.abs(), 2)}`,
        });
      }
    }
  }

  if (alerts.length > 0) {
    const firstAlert = alerts[0];
    if (firstAlert) {
      const submittedPayApp = pendingPayApps.find(
        (p) => p.status === "submitted",
      );
      if (submittedPayApp) {
        const dueDec = MoneyDecimal.from(
          submittedPayApp.currentPaymentDue,
        ).round(2);
        recommendations.push({
          action: "Accelerate Pay App Submission & Approval",
          impact: dueDec.toNumber(2),
          description: `Expedite approval of submitted Pay App ${submittedPayApp.applicationNumber} to realize $${formatMoneyFixed(dueDec, 2)} before the projected shortfall on ${firstAlert.date}.`,
        });
      } else {
        recommendations.push({
          action: "Accelerate Pay App Submission",
          impact: MoneyDecimal.from(firstAlert.amount)
            .abs()
            .times("1.2")
            .toNumber(2),
          description:
            "Submit the next payment application 5 days early to bridge the upcoming cash gap.",
        });
      }
    }
  } else if (currentCashPositionDec.gt(10000) && recommendations.length === 0) {
    recommendations.push({
      action: "Capture Early Vendor Payment Discounts",
      impact: currentCashPositionDec.times("0.02").toNumber(2),
      description:
        "Cash position is stable throughout the projection window. Consider leveraging 2/10 Net 30 vendor discounts.",
    });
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
