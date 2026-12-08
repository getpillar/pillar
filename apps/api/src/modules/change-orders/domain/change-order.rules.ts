import { MoneyDecimal, sumMoney, type DecimalInput } from "@pillar/shared";

export interface ChangeOrderInput {
  status: string;
  estimatedCost: DecimalInput;
  approvedCost: DecimalInput;
}

export const calculateChangeOrderSummary = (
  changeOrders: ChangeOrderInput[],
) => {
  return {
    totalCount: changeOrders.length,
    totalEstimated: sumMoney(
      changeOrders.map((co) => co.estimatedCost),
    ).toNumber(2),
    totalApproved: sumMoney(
      changeOrders
        .filter((co) => co.status === "approved")
        .map((co) => {
          const approved = MoneyDecimal.from(co.approvedCost);
          return approved.isZero() ? co.estimatedCost : approved;
        }),
    ).toNumber(2),
    pendingCount: changeOrders.filter((co) =>
      ["draft", "submitted", "under_review"].includes(co.status),
    ).length,
    approvedCount: changeOrders.filter((co) => co.status === "approved").length,
    rejectedCount: changeOrders.filter((co) => co.status === "rejected").length,
  };
};
