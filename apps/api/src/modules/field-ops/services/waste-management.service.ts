import { prisma, runInTransaction } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";

export const getDumpsterSwaps = async (projectId: string, tenantId: string) => {
  const swaps = await prisma.dumpsterSwap.findMany({
    where: { projectId, tenantId, deletedAt: null },
    include: {
      logger: { select: { id: true, name: true } },
    },
    orderBy: { swapDate: "desc" },
    take: 50,
  });

  return { data: swaps };
};

export const getDumpsterSwapSummary = async (
  projectId: string,
  tenantId: string,
) => {
  const swaps = await prisma.dumpsterSwap.findMany({
    where: { projectId, tenantId, deletedAt: null },
    select: {
      disposalMethod: true,
      actualTons: true,
      estimatedTons: true,
      cost: true,
    },
  });

  let totalTons = 0;
  let recycledTons = 0;
  let totalCost = 0;
  const byMethod: Record<
    string,
    { count: number; tons: number; cost: number }
  > = {};

  for (const swap of swaps) {
    const tons = Number(swap.actualTons ?? swap.estimatedTons ?? 0);
    const cost = Number(swap.cost ?? 0);

    totalTons += tons;
    totalCost += cost;

    let methodData = byMethod[swap.disposalMethod];
    if (!methodData) {
      methodData = { count: 0, tons: 0, cost: 0 };
      byMethod[swap.disposalMethod] = methodData;
    }
    methodData.count += 1;
    methodData.tons += tons;
    methodData.cost += cost;

    if (
      swap.disposalMethod === "recycling" ||
      swap.disposalMethod === "donation" ||
      swap.disposalMethod === "compost"
    ) {
      recycledTons += tons;
    }
  }

  const recyclingRate =
    totalTons > 0 ? Math.round((recycledTons / totalTons) * 100) : 0;

  return {
    data: {
      totalSwaps: swaps.length,
      totalTons: Math.round(totalTons * 100) / 100,
      recycledTons: Math.round(recycledTons * 100) / 100,
      recyclingRate,
      totalCost: Math.round(totalCost * 100) / 100,
      byMethod,
    },
  };
};

export const getDumpsterSwapById = async (id: string, tenantId: string) => {
  const swap = await prisma.dumpsterSwap.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      logger: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
    },
  });

  if (!swap) {
    return { error: "NOT_FOUND" };
  }

  return { data: swap };
};

export const createDumpsterSwap = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  swapDate: string;
  dumpsterSize: string;
  wasteType: string;
  disposalMethod: string;
  [key: string]: unknown;
}) => {
  const {
    tenantId,
    userId,
    projectId,
    swapDate,
    dumpsterSize,
    wasteType,
    disposalMethod,
    ...body
  } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const swap = await runInTransaction(async (tx) => {
    const swapNumber = await generateSequence(
      tx,
      projectId,
      "DUMPSTER_SWAP",
      "WM",
      3,
    );

    return tx.dumpsterSwap.create({
      data: {
        tenantId,
        projectId,
        swapNumber,
        dumpsterSize,
        wasteType,
        disposalMethod,
        swapDate: new Date(swapDate),
        ...body,
        loggedBy: userId,
      },
      include: {
        logger: { select: { id: true, name: true } },
      },
    });
  });

  return { data: swap };
};

export const updateDumpsterSwap = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (data.swapDate) {
    updateData.swapDate = new Date(data.swapDate as string);
  }

  const result = await prisma.dumpsterSwap.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.dumpsterSwap.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      logger: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteDumpsterSwap = async (id: string, tenantId: string) => {
  const result = await prisma.dumpsterSwap.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
