import { prisma } from "@pillar/database";
import { generateLevelingMatrix } from "@/modules/procurement/domain/bid-leveling.rules.js";

const LOCKED_BID_PACKAGE_STATUSES = ["CLOSED", "AWARDED"];

export interface AddAdjustmentData {
  bidPackageItemId?: string;
  amount: number;
  reason: string;
}

export const bidLevelingService = {
  /**
   * Builds a bid leveling matrix scoped strictly by tenant, project, and active project status.
   */
  async getLevelingMatrix(
    bidPackageId: string,
    tenantId: string,
    projectId?: string,
  ) {
    if (projectId) {
      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });

      if (!project) {
        return { error: "NOT_FOUND" as const };
      }
    }

    const pkg = await prisma.bidPackage.findFirst({
      where: {
        id: bidPackageId,
        tenantId,
        ...(projectId ? { projectId } : {}),
        project: { deletedAt: null },
      },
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

    if (!pkg) {
      return { error: "NOT_FOUND" as const };
    }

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

    return { data: generateLevelingMatrix(formattedPkg) };
  },

  /**
   * Adds a leveling adjustment (plug) after verifying tenant ownership and package/bid state.
   */
  async addAdjustment(
    bidId: string,
    tenantId: string,
    userId: string,
    data: AddAdjustmentData,
  ) {
    const bid = await prisma.bid.findFirst({
      where: {
        id: bidId,
        tenantId,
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

    if (LOCKED_BID_PACKAGE_STATUSES.includes(bid.bidPackage.status)) {
      return {
        error: "BAD_REQUEST" as const,
        message: `Cannot add leveling adjustments when bid package is in '${bid.bidPackage.status}' status`,
      };
    }

    if (data.bidPackageItemId) {
      const packageItem = await prisma.bidPackageItem.findFirst({
        where: {
          id: data.bidPackageItemId,
          tenantId,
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
        tenantId,
        bidId,
        bidPackageItemId: data.bidPackageItemId || null,
        amount: data.amount,
        reason: data.reason,
        createdBy: userId,
      },
    });

    return { data: adjustment };
  },

  /**
   * Deletes a leveling adjustment after verifying tenant ownership and mutable package/bid state.
   */
  async deleteAdjustment(adjustmentId: string, tenantId: string) {
    const adjustment = await prisma.bidLevelingAdjustment.findFirst({
      where: {
        id: adjustmentId,
        tenantId,
        bid: {
          bidPackage: {
            tenantId,
          },
        },
      },
      include: {
        bid: {
          select: {
            status: true,
            bidPackage: {
              select: { id: true, status: true },
            },
          },
        },
      },
    });

    if (!adjustment) {
      return {
        error: "NOT_FOUND" as const,
        message: "Bid leveling adjustment not found",
      };
    }

    if (
      adjustment.bid.status === "REJECTED" ||
      LOCKED_BID_PACKAGE_STATUSES.includes(adjustment.bid.bidPackage.status)
    ) {
      return {
        error: "BAD_REQUEST" as const,
        message:
          "Cannot remove leveling adjustments from a rejected bid or locked bid package",
      };
    }

    const result = await prisma.bidLevelingAdjustment.deleteMany({
      where: {
        id: adjustmentId,
        tenantId,
        bid: {
          bidPackage: {
            tenantId,
          },
        },
      },
    });

    if (result.count === 0) {
      return {
        error: "NOT_FOUND" as const,
        message: "Bid leveling adjustment not found",
      };
    }

    return { data: true };
  },
};
