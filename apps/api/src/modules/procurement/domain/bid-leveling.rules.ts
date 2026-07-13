export interface BidItemInput {
  id: string;
  bidPackageItemId: string | null;
  amount: number;
  isIncluded: boolean;
  notes: string | null;
}

export interface BidAdjustmentInput {
  id: string;
  bidPackageItemId: string | null;
  amount: number;
  reason: string;
}

export interface BidInput {
  id: string;
  subcontractorId: string;
  subcontractorName: string;
  totalAmount: number;
  items: BidItemInput[];
  adjustments: BidAdjustmentInput[];
}

export interface BidPackageItemInput {
  id: string;
  description: string;
  estimatedQuantity: number | null;
  unit: string | null;
}

export interface BidPackageInput {
  id: string;
  title: string;
  items: BidPackageItemInput[];
  bids: BidInput[];
}

export interface LevelingMatrixResult {
  bidPackage: {
    id: string;
    title: string;
  };
  bids: Array<{
    id: string;
    subcontractorId: string;
    subcontractorName: string;
    totalAmount: number;
    adjustedTotal: number;
    items: BidItemInput[];
    adjustments: BidAdjustmentInput[];
  }>;
  packageItems: BidPackageItemInput[];
}

export const generateLevelingMatrix = (
  pkg: BidPackageInput,
): LevelingMatrixResult => {
  return {
    bidPackage: {
      id: pkg.id,
      title: pkg.title,
    },
    bids: pkg.bids.map((bid) => {
      let adjustedTotal = bid.totalAmount;

      // Add all plugs to the adjusted total
      for (const adj of bid.adjustments) {
        adjustedTotal += adj.amount;
      }

      return {
        id: bid.id,
        subcontractorId: bid.subcontractorId,
        subcontractorName: bid.subcontractorName,
        totalAmount: bid.totalAmount,
        adjustedTotal,
        items: bid.items.map((item) => ({
          id: item.id,
          bidPackageItemId: item.bidPackageItemId,
          amount: item.amount,
          isIncluded: item.isIncluded,
          notes: item.notes,
        })),
        adjustments: bid.adjustments.map((adj) => ({
          id: adj.id,
          bidPackageItemId: adj.bidPackageItemId,
          amount: adj.amount,
          reason: adj.reason,
        })),
      };
    }),
    packageItems: pkg.items.map((item) => ({
      id: item.id,
      description: item.description,
      estimatedQuantity: item.estimatedQuantity,
      unit: item.unit,
    })),
  };
};
