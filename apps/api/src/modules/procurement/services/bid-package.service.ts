import { prisma } from "@pillar/database";

export interface CreateBidPackageItemData {
  description: string;
  estimatedQuantity?: number;
  unit?: string;
}

export interface CreateBidPackageData {
  title: string;
  scopeOfWork?: string;
  dueDate?: string;
  items: CreateBidPackageItemData[];
}

export const bidPackageService = {
  async getBidPackages(tenantId: string, projectId: string) {
    return prisma.bidPackage.findMany({
      where: { tenantId, projectId },
      include: {
        _count: {
          select: { bids: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async getBidPackage(id: string, tenantId: string) {
    return prisma.bidPackage.findUnique({
      where: { id, tenantId },
      include: {
        items: true,
        bids: {
          include: {
            subcontractor: {
              select: { companyName: true, contactName: true, rating: true },
            },
            items: true,
            adjustments: true,
          },
        },
      },
    });
  },

  async createBidPackage(
    tenantId: string,
    projectId: string,
    data: CreateBidPackageData,
  ) {
    const { title, scopeOfWork, dueDate, items } = data;

    return prisma.bidPackage.create({
      data: {
        tenantId,
        projectId,
        title,
        scopeOfWork,
        dueDate: dueDate ? new Date(dueDate) : null,
        items: {
          create: items.map((item: CreateBidPackageItemData) => ({
            description: item.description,
            estimatedQuantity: item.estimatedQuantity,
            unit: item.unit,
          })),
        },
      },
      include: { items: true },
    });
  },
};
