import { runInTransaction, prisma, type Prisma } from "@pillar/database";
import crypto from "crypto";
import { logger } from "@/common/logger.js";
import {
  CreateMaterialItemInput,
  UpdateMaterialItemInput,
  CreateMaterialTransactionInput,
} from "@pillar/shared";

export interface PaginationQuery {
  page?: number;
  limit?: number;
}

export interface GetProjectMaterialsQuery extends PaginationQuery {
  category?: string;
  status?: string;
}

export const getProjectMaterials = async (
  projectId: string,
  tenantId: string,
  query: GetProjectMaterialsQuery = {},
) => {
  const { category, status } = query;
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.MaterialItemWhereInput = {
    projectId,
    tenantId,
    isActive: true,
  };

  if (category && category.trim().length > 0) {
    where.category = category.trim();
  }

  if (status && status.trim().length > 0) {
    where.status = status.trim();
  }

  const [items, total] = await Promise.all([
    prisma.materialItem.findMany({
      where,
      orderBy: { name: "asc" },
      skip,
      take: limit,
    }),
    prisma.materialItem.count({ where }),
  ]);

  const pagination = {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };

  return { data: items, pagination };
};

export const getInventorySummary = async (
  projectId: string,
  tenantId: string,
) => {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const itemBaseWhere: Prisma.MaterialItemWhereInput = {
    projectId,
    tenantId,
    isActive: true,
    deletedAt: null,
  };

  const wasteBaseWhere: Prisma.MaterialTransactionWhereInput = {
    tenantId,
    deletedAt: null,
    materialItem: itemBaseWhere,
    transactionType: "waste",
    performedAt: { gte: startOfMonth },
  };

  const [itemAgg, lowStockCount, positiveWasteAgg, negativeWasteAgg] =
    await Promise.all([
      prisma.materialItem.aggregate({
        where: itemBaseWhere,
        _count: { _all: true },
        _sum: { totalValue: true },
      }),
      prisma.materialItem.count({
        where: {
          ...itemBaseWhere,
          status: { in: ["low_stock", "out_of_stock"] },
        },
      }),
      prisma.materialTransaction.aggregate({
        where: { ...wasteBaseWhere, quantity: { gte: 0 } },
        _sum: { quantity: true },
      }),
      prisma.materialTransaction.aggregate({
        where: { ...wasteBaseWhere, quantity: { lt: 0 } },
        _sum: { quantity: true },
      }),
    ]);

  const totalItems = itemAgg._count._all;
  const totalValue = Number(itemAgg._sum.totalValue ?? 0);
  const wasteThisMonth =
    Math.abs(Number(positiveWasteAgg._sum.quantity ?? 0)) +
    Math.abs(Number(negativeWasteAgg._sum.quantity ?? 0));

  return {
    data: { totalItems, totalValue, lowStockCount, wasteThisMonth },
  };
};

export const getReorderAlerts = async (
  projectId: string,
  tenantId: string,
  query: PaginationQuery = {},
) => {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const where = {
    projectId,
    tenantId,
    isActive: true,
    status: { in: ["low_stock", "out_of_stock"] },
  };

  const [items, total] = await Promise.all([
    prisma.materialItem.findMany({
      where,
      orderBy: { name: "asc" },
      skip,
      take: limit,
    }),
    prisma.materialItem.count({ where }),
  ]);

  const pagination = {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };

  return { data: items, pagination };
};

export const getMaterialByQrCode = async (qrCode: string, tenantId: string) => {
  const item = await prisma.materialItem.findFirst({
    where: { qrCode, tenantId, isActive: true },
    include: { project: true },
  });

  if (!item) {
    return { error: "NOT_FOUND" };
  }

  return { data: item };
};

export const getMaterialById = async (id: string, tenantId: string) => {
  const item = await prisma.materialItem.findFirst({
    where: { id, tenantId, isActive: true },
    include: {
      transactions: {
        orderBy: { performedAt: "desc" },
        take: 10,
        where: { deletedAt: null },
      },
    },
  });

  if (!item) {
    return { error: "NOT_FOUND" };
  }

  return { data: item };
};

export type CreateMaterialParams = CreateMaterialItemInput & {
  tenantId: string;
  createdBy: string;
};

export const createMaterial = async (params: CreateMaterialParams) => {
  const { tenantId, createdBy, qrCode, ...rest } = params;

  const resolvedQrCode = qrCode || crypto.randomUUID();

  const item = await prisma.materialItem.create({
    data: {
      ...rest,
      tenantId,
      createdBy,
      qrCode: resolvedQrCode,
    },
  });

  return { data: item };
};

export const updateMaterial = async (
  id: string,
  tenantId: string,
  data: UpdateMaterialItemInput,
  userId?: string,
) => {
  const existing = await prisma.materialItem.findFirst({
    where: { id, tenantId, isActive: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const item = await prisma.materialItem.update({
    where: { id },
    data,
  });

  logger.info(
    { materialId: id, tenantId, userId, changes: Object.keys(data) },
    "Material item updated",
  );

  return { data: item };
};

export const deleteMaterial = async (
  id: string,
  tenantId: string,
  userId?: string,
) => {
  const item = await prisma.materialItem.findFirst({
    where: { id, tenantId, isActive: true },
  });

  if (!item) {
    return { error: "NOT_FOUND" };
  }

  await prisma.materialItem.update({
    where: { id },
    data: { isActive: false },
  });

  logger.info(
    { materialId: id, tenantId, userId },
    "Material item soft-deleted",
  );

  return { data: true };
};

export const logMaterialTransaction = async (
  id: string,
  tenantId: string,
  userId: string,
  body: CreateMaterialTransactionInput,
) => {
  try {
    const transaction = await runInTransaction(async (tx) => {
      const item = await tx.materialItem.findFirst({
        where: { id, tenantId, isActive: true },
      });

      if (!item) throw new Error("NOT_FOUND");

      const previousQty = item.quantityOnHand.toNumber();
      const delta =
        body.transactionType === "usage" || body.transactionType === "waste"
          ? -Math.abs(body.quantity as number)
          : Math.abs(body.quantity as number);
      const newQty = previousQty + delta;

      const trx = await tx.materialTransaction.create({
        data: {
          tenantId,
          materialItemId: id,
          transactionType: body.transactionType,
          quantity: body.quantity,
          previousQty,
          newQty,
          referenceNumber: body.referenceNumber,
          location: body.location,
          taskDescription: body.taskDescription,
          fromProjectId: body.fromProjectId,
          toProjectId: body.toProjectId,
          photoUrl: body.photoUrl,
          notes: body.notes,
          performedBy: userId,
          performedAt: new Date(),
        },
      });

      let status = "in_stock";
      if (newQty <= 0) status = "out_of_stock";
      else if (item.minimumStock && newQty <= item.minimumStock.toNumber())
        status = "low_stock";

      const unitCost = item.unitCost ? item.unitCost.toNumber() : 0;
      const totalValue = newQty * unitCost;

      await tx.materialItem.update({
        where: { id },
        data: { quantityOnHand: newQty, status, totalValue },
      });

      return trx;
    });

    return { data: transaction };
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      logger.warn(
        { materialItemId: id, tenantId },
        "Material item not found for transaction",
      );
      return { error: "NOT_FOUND" };
    }
    logger.error(error, "Error logging material transaction");
    throw error;
  }
};

export const getMaterialTransactions = async (
  id: string,
  tenantId: string,
  query: PaginationQuery = {},
) => {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const item = await prisma.materialItem.findFirst({
    where: { id, tenantId, isActive: true },
    select: { id: true },
  });

  if (!item) {
    return { error: "NOT_FOUND" as const };
  }

  const where = { materialItemId: id, tenantId };

  const [transactions, total] = await Promise.all([
    prisma.materialTransaction.findMany({
      where,
      orderBy: { performedAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.materialTransaction.count({ where }),
  ]);

  const pagination = {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };

  return { data: transactions, pagination };
};
