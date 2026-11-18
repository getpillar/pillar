import { prisma } from "@pillar/database";
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/modules/procurement/services/procurement.util.js";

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
  /**
   * Lists bid packages for an active tenant project with optional filters and pagination.
   */
  async getBidPackages(
    tenantId: string,
    projectId: string,
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
    },
  ) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId, deletedAt: null },
      select: { id: true },
    });

    if (!project) {
      return { error: "NOT_FOUND" as const };
    }

    const { page, limit, skip } = normalizePagination(query);

    const where: Record<string, unknown> = {
      tenantId,
      projectId,
    };

    if (query?.status) {
      where.status = query.status;
    }

    if (query?.search?.trim()) {
      const trimmed = query.search.trim();
      where.OR = [
        { title: { contains: trimmed, mode: "insensitive" } },
        { scopeOfWork: { contains: trimmed, mode: "insensitive" } },
      ];
    }

    const [packages, totalRaw] = await Promise.all([
      prisma.bidPackage.findMany({
        where,
        include: {
          _count: {
            select: { bids: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.bidPackage.count({ where }),
    ]);

    return {
      data: packages,
      pagination: buildPaginationMeta(totalRaw, page, limit, packages.length),
    };
  },

  /**
   * Fetches a single bid package scoped by tenant (and optional project) on a non-deleted project.
   */
  async getBidPackage(id: string, tenantId: string, projectId?: string) {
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
        id,
        tenantId,
        ...(projectId ? { projectId } : {}),
        project: { deletedAt: null },
      },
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

    if (!pkg) {
      return { error: "NOT_FOUND" as const };
    }

    return { data: pkg };
  },

  /**
   * Creates a bid package under an active tenant project with validated line items.
   */
  async createBidPackage(
    tenantId: string,
    projectId: string,
    data: CreateBidPackageData,
  ) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId, deletedAt: null },
      select: { id: true },
    });

    if (!project) {
      return { error: "NOT_FOUND" as const };
    }

    if (!data.items || data.items.length === 0) {
      return {
        error: "BAD_REQUEST" as const,
        message: "At least one bid package item is required",
      };
    }

    const { title, scopeOfWork, dueDate, items } = data;

    const pkg = await prisma.bidPackage.create({
      data: {
        tenantId,
        projectId,
        title,
        scopeOfWork: scopeOfWork ?? null,
        dueDate: dueDate ? new Date(dueDate) : null,
        items: {
          create: items.map((item: CreateBidPackageItemData) => ({
            tenantId,
            description: item.description,
            estimatedQuantity: item.estimatedQuantity,
            unit: item.unit,
          })),
        },
      },
      include: { items: true },
    });

    return { data: pkg };
  },
};
