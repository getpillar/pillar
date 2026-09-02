import { prisma } from "@pillar/database";
import type { CreateFuelLogInput, UpdateFuelLogInput } from "@pillar/shared";
import { EMISSION_FACTORS } from "@pillar/shared";

export function computeCo2(fuelType: string, gallons: number): number {
  const factor =
    EMISSION_FACTORS[fuelType as keyof typeof EMISSION_FACTORS] ?? 0;
  return parseFloat((gallons * factor).toFixed(2));
}

export const getEquipmentFuelLogs = async (
  equipmentId: string,
  tenantId: string,
  query: {
    from?: string;
    to?: string;
    fuelType?: string;
    page: number;
    limit: number;
  },
) => {
  const { from, to, fuelType, page, limit } = query;

  const where: Record<string, unknown> = {
    equipmentId,
    tenantId,
    deletedAt: null,
  };
  if (fuelType) where.fuelType = fuelType;
  if (from || to) {
    where.fuelDate = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }

  const [logs, total] = await Promise.all([
    prisma.fuelLog.findMany({
      where,
      orderBy: { fuelDate: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.fuelLog.count({ where }),
  ]);

  return {
    data: logs,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const getProjectFuelLogs = async (
  projectId: string,
  tenantId: string,
  query: { from?: string; to?: string; page: number; limit: number },
) => {
  const { from, to, page, limit } = query;

  const where: Record<string, unknown> = {
    projectId,
    tenantId,
    deletedAt: null,
  };
  if (from || to) {
    where.fuelDate = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }

  const [logs, total] = await Promise.all([
    prisma.fuelLog.findMany({
      where,
      include: {
        equipment: {
          select: { id: true, name: true, assetTag: true, category: true },
        },
      },
      orderBy: { fuelDate: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.fuelLog.count({ where }),
  ]);

  return {
    data: logs,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const getEquipmentFuelSummary = async (
  equipmentId: string,
  tenantId: string,
) => {
  const logs = await prisma.fuelLog.findMany({
    where: { equipmentId, tenantId, deletedAt: null },
    select: { fuelType: true, gallons: true, totalCost: true, co2Pounds: true },
  });

  const byFuelTypeMap = new Map<
    string,
    { gallons: number; co2Pounds: number; cost: number }
  >();
  let totalGallons = 0;
  let totalCost = 0;
  let totalCo2Pounds = 0;

  for (const log of logs) {
    const g = log.gallons.toNumber();
    const c = log.totalCost?.toNumber() ?? 0;
    const co2 = log.co2Pounds?.toNumber() ?? 0;
    totalGallons += g;
    totalCost += c;
    totalCo2Pounds += co2;

    const existing = byFuelTypeMap.get(log.fuelType) ?? {
      gallons: 0,
      co2Pounds: 0,
      cost: 0,
    };
    byFuelTypeMap.set(log.fuelType, {
      gallons: existing.gallons + g,
      co2Pounds: existing.co2Pounds + co2,
      cost: existing.cost + c,
    });
  }

  const byFuelType = Array.from(byFuelTypeMap.entries()).map(
    ([fuelType, agg]) => ({ fuelType, ...agg }),
  );

  return {
    data: {
      totalGallons: parseFloat(totalGallons.toFixed(2)),
      totalCost: parseFloat(totalCost.toFixed(2)),
      totalCo2Pounds: parseFloat(totalCo2Pounds.toFixed(2)),
      logCount: logs.length,
      byFuelType,
    },
  };
};

export const getProjectFuelSummary = async (
  projectId: string,
  tenantId: string,
) => {
  const logs = await prisma.fuelLog.findMany({
    where: { projectId, tenantId, deletedAt: null },
    select: { fuelType: true, gallons: true, totalCost: true, co2Pounds: true },
  });

  const byFuelTypeMap = new Map<
    string,
    { gallons: number; co2Pounds: number; cost: number }
  >();
  let totalGallons = 0;
  let totalCost = 0;
  let totalCo2Pounds = 0;

  for (const log of logs) {
    const g = log.gallons.toNumber();
    const c = log.totalCost?.toNumber() ?? 0;
    const co2 = log.co2Pounds?.toNumber() ?? 0;
    totalGallons += g;
    totalCost += c;
    totalCo2Pounds += co2;

    const existing = byFuelTypeMap.get(log.fuelType) ?? {
      gallons: 0,
      co2Pounds: 0,
      cost: 0,
    };
    byFuelTypeMap.set(log.fuelType, {
      gallons: existing.gallons + g,
      co2Pounds: existing.co2Pounds + co2,
      cost: existing.cost + c,
    });
  }

  return {
    data: {
      totalGallons: parseFloat(totalGallons.toFixed(2)),
      totalCost: parseFloat(totalCost.toFixed(2)),
      totalCo2Pounds: parseFloat(totalCo2Pounds.toFixed(2)),
      logCount: logs.length,
      byFuelType: Array.from(byFuelTypeMap.entries()).map(
        ([fuelType, agg]) => ({ fuelType, ...agg }),
      ),
    },
  };
};

export const getFuelLogById = async (id: string, tenantId: string) => {
  const log = await prisma.fuelLog.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!log) {
    return { error: "NOT_FOUND" };
  }

  return { data: log };
};

export const createFuelLog = async (
  params: CreateFuelLogInput & {
    tenantId: string;
    userId: string;
  },
) => {
  const { tenantId, userId } = params;

  const equipment = await prisma.equipment.findFirst({
    where: { id: params.equipmentId, tenantId, deletedAt: null },
  });
  if (!equipment) {
    return { error: "NOT_FOUND" };
  }

  const co2Pounds = computeCo2(params.fuelType, Number(params.gallons));

  const log = await prisma.fuelLog.create({
    data: {
      tenantId,
      equipmentId: params.equipmentId,
      projectId: params.projectId ?? null,
      fuelDate: new Date(params.fuelDate),
      fuelType: params.fuelType,
      gallons: Number(params.gallons),
      costPerGallon: params.costPerGallon ? Number(params.costPerGallon) : null,
      totalCost: params.totalCost ? Number(params.totalCost) : null,
      receiptUrl: params.receiptUrl ?? null,
      meterReading: params.meterReading ? Number(params.meterReading) : null,
      meterUnit: params.meterUnit ?? null,
      fuelSource: params.fuelSource,
      vendorName: params.vendorName ?? null,
      co2Pounds,
      notes: params.notes ?? null,
      loggedBy: userId,
    },
  });

  return { data: log };
};

export const updateFuelLog = async (
  id: string,
  tenantId: string,
  body: UpdateFuelLogInput,
) => {
  const existing = await prisma.fuelLog.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const updateResult = await prisma.fuelLog.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: {
      ...(body.fuelDate ? { fuelDate: new Date(body.fuelDate) } : {}),
      ...(body.fuelType !== undefined ? { fuelType: body.fuelType } : {}),
      ...(body.gallons !== undefined ? { gallons: body.gallons } : {}),
      ...(body.costPerGallon !== undefined
        ? { costPerGallon: body.costPerGallon }
        : {}),
      ...(body.totalCost !== undefined ? { totalCost: body.totalCost } : {}),
      ...(body.receiptUrl !== undefined ? { receiptUrl: body.receiptUrl } : {}),
      ...(body.meterReading !== undefined
        ? { meterReading: body.meterReading }
        : {}),
      ...(body.meterUnit !== undefined ? { meterUnit: body.meterUnit } : {}),
      ...(body.fuelSource !== undefined ? { fuelSource: body.fuelSource } : {}),
      ...(body.vendorName !== undefined ? { vendorName: body.vendorName } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
      co2Pounds: computeCo2(
        body.fuelType ?? existing.fuelType,
        body.gallons ?? existing.gallons.toNumber(),
      ),
    },
  });

  if (updateResult.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.fuelLog.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  return { data: updated };
};

export const deleteFuelLog = async (id: string, tenantId: string) => {
  const result = await prisma.fuelLog.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
