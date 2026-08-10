import { prisma } from "@pillar/database";
import type { CreateCostCodeInput } from "@pillar/shared";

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
