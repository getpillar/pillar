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

  async addAdjustment(
    bidId: string,
    tenantId: string,
    userId: string,
    data: AddAdjustmentData,
  ) {
    // Validate bid exists and belongs to this tenant via its parent bidPackage
    const bid = await prisma.bid.findFirst({
      where: {
        id: bidId,
        bidPackage: {
          tenantId,
        },
      },
      include: {
        bidPackage: {
          select: { id: true, tenantId: true, status: true },
        },
      },
    });

    if (!bid) {
      return { error: "NOT_FOUND" as const, message: "Bid not found" };
    }

    if (bid.status === "REJECTED") {
      return {
        error: "BAD_REQUEST" as const,
        message: "Cannot add leveling adjustments to a rejected bid",
      };
    }

    // If a specific line item is targeted, verify it exists and belongs to the same bid package
    if (data.bidPackageItemId) {
      const packageItem = await prisma.bidPackageItem.findFirst({
        where: {
          id: data.bidPackageItemId,
          bidPackageId: bid.bidPackageId,
        },
      });

      if (!packageItem) {
        return {
          error: "ITEM_NOT_FOUND" as const,
          message: "Bid package item not found for this bid package",
        };
      }
    }

    const adjustment = await prisma.bidLevelingAdjustment.create({
      data: {
        bidId,
        bidPackageItemId: data.bidPackageItemId || null,
        amount: data.amount,
        reason: data.reason,
        createdBy: userId,
      },
    });

    return { data: adjustment };
  },
};
