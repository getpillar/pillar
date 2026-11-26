import { prisma } from "@pillar/database";
import type { CreateCostCodeInput, UpdateCostCodeInput } from "@pillar/shared";

export const getCostCodes = async (tenantId: string) => {
  const codes = await prisma.costCode.findMany({
    where: { tenantId, deletedAt: null },
    include: {
      parentCostCode: {
        select: { id: true, code: true, division: true, description: true },
      },
      childCostCodes: {
        select: { id: true, code: true, division: true, description: true },
      },
    },
    orderBy: [{ division: "asc" }, { code: "asc" }],
  });

  return { data: codes };
};

export const createCostCode = async (
  params: CreateCostCodeInput & { tenantId: string },
) => {
  const { tenantId, ...body } = params;

  const existing = await prisma.costCode.findUnique({
    where: { tenantId_code: { tenantId, code: body.code } },
  });

  if (existing) {
    return { error: "CODE_EXISTS" };
  }

  const costCode = await prisma.costCode.create({
    data: {
      tenantId,
      code: body.code,
      division: body.division,
      description: body.description,
      parentCostCodeId: body.parentCostCodeId ?? null,
    },
    include: {
      parentCostCode: { select: { id: true, code: true, division: true } },
    },
  });

  return { data: costCode };
};

export const updateCostCode = async (
  id: string,
  tenantId: string,
  data: UpdateCostCodeInput,
) => {
  const costCode = await prisma.costCode.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!costCode) {
    return { error: "NOT_FOUND" };
  }

  if (data.code && data.code !== costCode.code) {
    const existing = await prisma.costCode.findFirst({
      where: { tenantId, code: data.code, id: { not: id }, deletedAt: null },
    });

    if (existing) {
      return { error: "CODE_EXISTS" };
    }
  }

  if (data.parentCostCodeId && data.parentCostCodeId === id) {
    return { error: "INVALID_PARENT" };
  }

  const updateData: {
    code?: string;
    division?: string;
    description?: string;
    parentCostCodeId?: string | null;
  } = {};

  if (data.code !== undefined) updateData.code = data.code;
  if (data.division !== undefined) updateData.division = data.division;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.parentCostCodeId !== undefined) {
    updateData.parentCostCodeId = data.parentCostCodeId;
  }

  const updated = await prisma.costCode.update({
    where: { id, tenantId },
    data: updateData,
    include: {
      parentCostCode: { select: { id: true, code: true, division: true } },
    },
  });

  return { data: updated };
};

export const deleteCostCode = async (id: string, tenantId: string) => {
  const costCode = await prisma.costCode.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!costCode) {
    return { error: "NOT_FOUND" };
  }

  const inUseCount = await prisma.budgetItem.count({
    where: { costCodeId: id, tenantId, deletedAt: null },
  });

  if (inUseCount > 0) {
    return {
      error: "IN_USE",
      message:
        "Cost code is assigned to active budget line items and cannot be deleted.",
    };
  }

  const childCount = await prisma.costCode.count({
    where: { parentCostCodeId: id, tenantId, deletedAt: null },
  });

  if (childCount > 0) {
    return {
      error: "HAS_CHILDREN",
      message: "Cost code has active child cost codes and cannot be deleted.",
    };
  }

  await prisma.costCode.update({
    where: { id, tenantId },
    data: { deletedAt: new Date() },
  });

  return { data: null };
};
