import { prisma } from "@pillar/database";
import type {
  CreateMileageLogInput,
  UpdateMileageLogInput,
} from "@pillar/shared";

export const getEquipmentMileageLogs = async (
  equipmentId: string,
  tenantId: string,
  query: {
    from?: string;
    to?: string;
    tripType?: string;
    page: number;
    limit: number;
  },
) => {
  const { from, to, tripType, page, limit } = query;

  const where: Record<string, unknown> = {
    equipmentId,
    tenantId,
    deletedAt: null,
  };
  if (tripType) where.tripType = tripType;
  if (from || to) {
    where.tripDate = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }

  const [logs, total] = await Promise.all([
    prisma.mileageLog.findMany({
      where,
      orderBy: { tripDate: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.mileageLog.count({ where }),
  ]);

  return {
    data: logs,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const getProjectMileageLogs = async (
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
    where.tripDate = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }

  const [logs, total] = await Promise.all([
    prisma.mileageLog.findMany({
      where,
      include: {
        equipment: { select: { id: true, name: true, assetTag: true } },
      },
      orderBy: { tripDate: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.mileageLog.count({ where }),
  ]);

  return {
    data: logs,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const getYearlyMileageSummary = async (
  year: number,
  tenantId: string,
) => {
  const logs = await prisma.mileageLog.findMany({
    where: {
      tenantId,
      deletedAt: null,
      tripDate: {
        gte: new Date(`${year}-01-01`),
        lte: new Date(`${year}-12-31`),
      },
    },
    select: {
      tripDate: true,
      tripType: true,
      totalMiles: true,
      deductionAmount: true,
    },
    orderBy: { tripDate: "asc" },
  });

  const byMonthMap = new Map<
    string,
    { miles: number; deduction: number; trips: number }
  >();

  let totalMiles = 0;
  let businessMiles = 0;
  let totalDeduction = 0;

  for (const log of logs) {
    const month = log.tripDate.toISOString().slice(0, 7); // "2024-01"
    const miles = log.totalMiles.toNumber();
    const deduction = log.deductionAmount?.toNumber() ?? 0;

    totalMiles += miles;
    if (log.tripType === "business") {
      businessMiles += miles;
      totalDeduction += deduction;
    }

    const existing = byMonthMap.get(month) ?? {
      miles: 0,
      deduction: 0,
      trips: 0,
    };
    byMonthMap.set(month, {
      miles: existing.miles + (log.tripType === "business" ? miles : 0),
      deduction: existing.deduction + deduction,
      trips: existing.trips + 1,
    });
  }

  const byMonth = Array.from(byMonthMap.entries()).map(([m, agg]) => ({
    month: m,
    ...agg,
  }));

  return {
    data: {
      totalMiles: parseFloat(totalMiles.toFixed(1)),
      businessMiles: parseFloat(businessMiles.toFixed(1)),
      totalDeduction: parseFloat(totalDeduction.toFixed(2)),
      tripCount: logs.length,
      byMonth,
    },
  };
};

export const getMileageLogById = async (id: string, tenantId: string) => {
  const log = await prisma.mileageLog.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!log) {
    return { error: "NOT_FOUND" };
  }

  return { data: log };
};

export const createMileageLog = async (
  params: CreateMileageLogInput & {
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

  const totalMiles = parseFloat(
    (Number(params.odometerEnd) - Number(params.odometerStart)).toFixed(1),
  );
  if (totalMiles <= 0) {
    return { error: "INVALID_MILEAGE" };
  }

  const irsRate = params.irsRate ? Number(params.irsRate) : 0;
  const deductionAmount =
    params.tripType === "business"
      ? parseFloat((totalMiles * irsRate).toFixed(2))
      : null;

  const log = await prisma.mileageLog.create({
    data: {
      tenantId,
      equipmentId: params.equipmentId,
      projectId: params.projectId ?? null,
      tripDate: new Date(params.tripDate),
      purpose: params.purpose,
      odometerStart: Number(params.odometerStart),
      odometerEnd: Number(params.odometerEnd),
      totalMiles,
      fromLocation: params.fromLocation ?? null,
      toLocation: params.toLocation ?? null,
      isRoundTrip: Boolean(params.isRoundTrip),
      irsRate,
      deductionAmount,
      tripType: params.tripType,
      notes: params.notes ?? null,
      loggedBy: userId,
    },
  });

  return { data: log };
};

export const updateMileageLog = async (
  id: string,
  tenantId: string,
  body: UpdateMileageLogInput,
) => {
  const existing = await prisma.mileageLog.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const newStart = body.odometerStart ?? existing.odometerStart.toNumber();
  const newEnd = body.odometerEnd ?? existing.odometerEnd.toNumber();
  const totalMiles = parseFloat((newEnd - newStart).toFixed(1));
  const irsRate = body.irsRate ?? existing.irsRate.toNumber();
  const tripType = body.tripType ?? existing.tripType;
  const deductionAmount =
    tripType === "business"
      ? parseFloat((totalMiles * irsRate).toFixed(2))
      : null;

  const updateResult = await prisma.mileageLog.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: {
      ...(body.tripDate ? { tripDate: new Date(body.tripDate) } : {}),
      ...(body.purpose !== undefined ? { purpose: body.purpose } : {}),
      odometerStart: newStart,
      odometerEnd: newEnd,
      totalMiles,
      ...(body.fromLocation !== undefined
        ? { fromLocation: body.fromLocation }
        : {}),
      ...(body.toLocation !== undefined ? { toLocation: body.toLocation } : {}),
      ...(body.isRoundTrip !== undefined
        ? { isRoundTrip: body.isRoundTrip }
        : {}),
      irsRate,
      deductionAmount,
      tripType,
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
    },
  });

  if (updateResult.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.mileageLog.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  return { data: updated };
};

export const deleteMileageLog = async (id: string, tenantId: string) => {
  const result = await prisma.mileageLog.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
