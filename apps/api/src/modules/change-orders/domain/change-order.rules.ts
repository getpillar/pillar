export interface ChangeOrderInput {
  status: string;
  estimatedCost: number | null | string | unknown;
  approvedCost: number | null | string | unknown;
}

export const calculateChangeOrderSummary = (
  changeOrders: ChangeOrderInput[],
) => {
  return {
    totalCount: changeOrders.length,
    totalEstimated: changeOrders.reduce(
      (sum, co) => sum + (Number(co.estimatedCost) || 0),
      0,
    ),
    totalApproved: changeOrders
      .filter((co) => co.status === "approved")
      .reduce(
        (sum, co) =>
          sum + (Number(co.approvedCost) || Number(co.estimatedCost) || 0),
        0,
      ),
    pendingCount: changeOrders.filter((co) =>
      ["draft", "submitted", "under_review"].includes(co.status),
    ).length,
    approvedCount: changeOrders.filter((co) => co.status === "approved").length,
    rejectedCount: changeOrders.filter((co) => co.status === "rejected").length,
  };
};
