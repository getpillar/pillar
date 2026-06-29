import { prisma } from "@pillar/database";

export interface AddAdjustmentData {
  bidPackageItemId?: string;
  amount: number;
  reason: string;
}

export const bidLevelingService = {
  async getLevelingMatrix(bidPackageId: string, tenantId: string) {
    const pkg = await prisma.bidPackage.findUnique({
      where: { id: bidPackageId, tenantId },
      include: {
        items: true,
        bids: {
          where: { status: { not: "REJECTED" } },
          include: {
            subcontractor: {
              select: { companyName: true },
            },
            items: true,
            adjustments: true,
          },
        },
      },
    });

    if (!pkg) return null;

    // Build the matrix data structure
    const matrix = {
      bidPackage: {
        id: pkg.id,
        title: pkg.title,
      },
      bids: pkg.bids.map((bid) => {
        let adjustedTotal = bid.totalAmount.toNumber();
        
        // Add all plugs to the adjusted total
        for (const adj of bid.adjustments) {
          adjustedTotal += adj.amount.toNumber();
        }

        return {
          id: bid.id,
          subcontractorId: bid.subcontractorId,
          subcontractorName: bid.subcontractor.companyName,
          totalAmount: bid.totalAmount.toNumber(),
          adjustedTotal,
          items: bid.items.map((item) => ({
            id: item.id,
            bidPackageItemId: item.bidPackageItemId,
            amount: item.amount.toNumber(),
            isIncluded: item.isIncluded,
            notes: item.notes,
          })),
          adjustments: bid.adjustments.map((adj) => ({
            id: adj.id,
            bidPackageItemId: adj.bidPackageItemId,
            amount: adj.amount.toNumber(),
            reason: adj.reason,
          })),
        };
      }),
      packageItems: pkg.items.map((item) => ({
        id: item.id,
        description: item.description,
        estimatedQuantity: item.estimatedQuantity?.toNumber(),
        unit: item.unit,
      })),
    };

    return matrix;
  },

  async addAdjustment(bidId: string, userId: string, data: AddAdjustmentData) {
    // Validate bid exists
    const bid = await prisma.bid.findUnique({ where: { id: bidId } });
    if (!bid) throw new Error("Bid not found");

    return prisma.bidLevelingAdjustment.create({
      data: {
        bidId,
        bidPackageItemId: data.bidPackageItemId || null,
        amount: data.amount,
        reason: data.reason,
        createdBy: userId,
      },
    });
  },
};
