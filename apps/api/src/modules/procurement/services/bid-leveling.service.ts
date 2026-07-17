import { prisma } from "@pillar/database";
import { generateLevelingMatrix } from "@/modules/procurement/domain/bid-leveling.rules.js";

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

    const formattedPkg = {
      id: pkg.id,
      title: pkg.title,
      items: pkg.items.map((item) => ({
        id: item.id,
        description: item.description,
        estimatedQuantity: item.estimatedQuantity?.toNumber() ?? null,
        unit: item.unit,
      })),
      bids: pkg.bids.map((bid) => ({
        id: bid.id,
        subcontractorId: bid.subcontractorId,
        subcontractorName: bid.subcontractor.companyName,
        totalAmount: bid.totalAmount.toNumber(),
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
      })),
    };

    return generateLevelingMatrix(formattedPkg);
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
