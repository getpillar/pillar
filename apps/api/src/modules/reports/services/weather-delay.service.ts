import { prisma } from "@pillar/database";

export const getWeatherDelays = async (
  projectId: string,
  tenantId: string,
  params?: {
    weatherType?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  },
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const {
    weatherType,
    startDate,
    endDate,
    page = 1,
    limit = 50,
  } = params || {};

  const weatherDelays = await prisma.weatherDelay.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(weatherType && { weatherType }),
      ...((startDate || endDate) && {
        delayDate: {
          ...(startDate && { gte: new Date(startDate) }),
          ...(endDate && { lte: new Date(endDate) }),
        },
      }),
    },
    include: {
      documenter: { select: { id: true, name: true } },
      dailyReport: { select: { id: true, reportDate: true } },
    },
    orderBy: [{ delayDate: "desc" }],
    skip: (page - 1) * limit,
    take: limit,
  });

  return { data: weatherDelays };
};

export const getWeatherDelaySummary = async (
  projectId: string,
  tenantId: string,
) => {
  const delays = await prisma.weatherDelay.findMany({
    where: { projectId, tenantId, deletedAt: null },
    select: {
      weatherType: true,
      hoursLost: true,
      fullDayLost: true,
    },
  });

  const byType: Record<string, { count: number; hoursLost: number }> = {};
  let totalHoursLost = 0;
  let totalFullDaysLost = 0;

  for (const delay of delays) {
    const hours = Number(delay.hoursLost);
    totalHoursLost += hours;
    if (delay.fullDayLost) totalFullDaysLost++;

    let typeStats = byType[delay.weatherType];
    if (!typeStats) {
      typeStats = { count: 0, hoursLost: 0 };
      byType[delay.weatherType] = typeStats;
    }
    typeStats.count++;
    typeStats.hoursLost += hours;
  }

  return {
    data: {
      totalDelays: delays.length,
      totalHoursLost,
      totalFullDaysLost,
      byType,
    },
  };
};

export const getWeatherDelayById = async (id: string, tenantId: string) => {
  const delay = await prisma.weatherDelay.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      documenter: { select: { id: true, name: true } },
      dailyReport: { select: { id: true, reportDate: true } },
    },
  });

  if (!delay) {
    return { error: "NOT_FOUND" };
  }

  return { data: delay };
};

export const createWeatherDelay = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  delayDate: string;
  weatherType: string;
  hoursLost: number | string;
  dailyReportId?: string | null;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, delayDate: delayDateStr, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  if (body.dailyReportId && typeof body.dailyReportId === "string") {
    const dailyReport = await prisma.dailyReport.findFirst({
      where: { id: body.dailyReportId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!dailyReport) {
      return { error: "DAILY_REPORT_NOT_FOUND" as const };
    }
  }

  const delayDate = new Date(delayDateStr);

  const delay = await prisma.weatherDelay.create({
    data: {
      ...body,
      tenantId,
      delayDate,
      weatherType: params.weatherType,
      hoursLost: Number(params.hoursLost),
      documentedBy: userId,
    },
    include: {
      documenter: { select: { id: true, name: true } },
      dailyReport: { select: { id: true, reportDate: true } },
    },
  });

  return { data: delay };
};

export const updateWeatherDelay = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (typeof data.delayDate === "string")
    updateData.delayDate = new Date(data.delayDate);

  const result = await prisma.weatherDelay.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.weatherDelay.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      documenter: { select: { id: true, name: true } },
      dailyReport: { select: { id: true, reportDate: true } },
    },
  });

  return { data: updated };
};

export const deleteWeatherDelay = async (id: string, tenantId: string) => {
  const result = await prisma.weatherDelay.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
