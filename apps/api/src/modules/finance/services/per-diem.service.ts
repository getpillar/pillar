import { prisma } from "@pillar/database";
import { lookupGsaRate } from "@/modules/finance/domain/gsa-rates.data.js";

export const getGsaRates = async (zipCode: string) => {
  const rate = await lookupGsaRate(zipCode);
  return { data: rate };
};

export const calculatePerDiem = async (data: Record<string, unknown>) => {
  const rate = await lookupGsaRate(String(data.jobSiteZip));

  const start = new Date(data.startDate as string);
  const end = new Date(data.endDate as string);

  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
    return { error: "BAD_REQUEST" };
  }

  const diffTime = Math.abs(end.getTime() - start.getTime());
  const totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

  if (totalDays <= 0) {
    return { error: "BAD_REQUEST" };
  }

  let totalMeals = 0;
  const firstLastDayRate = rate.meals * 0.75;

  if (totalDays === 1) {
    totalMeals = firstLastDayRate;
  } else {
    totalMeals = firstLastDayRate * 2 + rate.meals * (totalDays - 2);
  }

  const totalLodging = rate.lodging * (totalDays - 1);
  const totalIncidentals = rate.incidentals * totalDays;

  const totalAmount = totalLodging + totalMeals + totalIncidentals;

  return {
    data: {
      totalDays,
      rate,
      firstLastDayRate,
      totalLodging,
      totalMeals,
      totalIncidentals,
      totalAmount,
    },
  };
};

export const getProjectPerDiemRecords = async (
  projectId: string,
  tenantId: string,
  options?: { page?: number; limit?: number },
) => {
  const page = options?.page && options.page > 0 ? options.page : 1;
  const limit = options?.limit && options.limit > 0 ? options.limit : 50;
  const skip = (page - 1) * limit;

  const records = await prisma.perDiemRecord.findMany({
    where: { tenantId, projectId, deletedAt: null },
    orderBy: { startDate: "desc" },
    take: limit,
    skip,
  });

  return { data: records };
};

export const createPerDiemRecord = async (params: {
  tenantId: string;
  userId: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, ...data } = params;

  const rate = await lookupGsaRate(String(data.jobSiteZip));
  const start = new Date(data.startDate as string);
  const end = new Date(data.endDate as string);
  const diffTime = Math.abs(end.getTime() - start.getTime());
  const totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

  let totalMeals = 0;
  const firstLastDayRate = rate.meals * 0.75;

  if (totalDays === 1) {
    totalMeals = firstLastDayRate;
  } else {
    totalMeals = firstLastDayRate * 2 + rate.meals * (totalDays - 2);
  }

  const totalLodging = rate.lodging * (totalDays - 1);
  const totalIncidentals = rate.incidentals * totalDays;
  const totalAmount = totalLodging + totalMeals + totalIncidentals;

  const record = await prisma.perDiemRecord.create({
    data: {
      tenantId,
      projectId: String(data.projectId),
      workerId: String(data.workerId),
      startDate: start,
      endDate: end,
      totalDays,
      jobSiteZip: String(data.jobSiteZip),
      homeZip: data.homeZip ? String(data.homeZip) : undefined,
      city: rate.city,
      state: rate.state,
      county: rate.county,
      lodgingRate: rate.lodging,
      mealsRate: rate.meals,
      incidentalRate: rate.incidentals,
      totalDailyRate: rate.lodging + rate.meals + rate.incidentals,
      fiscalYear: rate.fiscalYear,
      firstLastDayRate,
      totalLodging,
      totalMeals,
      totalIncidentals,
      totalAmount,
      notes: data.notes ? String(data.notes) : undefined,
      createdBy: userId,
      status: "calculated",
    },
  });

  return { data: record };
};

export const submitPerDiemRecord = async (id: string, tenantId: string) => {
  const record = await prisma.perDiemRecord.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!record) {
    return { error: "NOT_FOUND" };
  }

  const updatedRecord = await prisma.perDiemRecord.update({
    where: { id },
    data: {
      status: "submitted",
      submittedAt: new Date(),
    },
  });

  return { data: updatedRecord };
};

export const approvePerDiemRecord = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const record = await prisma.perDiemRecord.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!record) {
    return { error: "NOT_FOUND" };
  }

  const updatedRecord = await prisma.perDiemRecord.update({
    where: { id },
    data: {
      status: "approved",
      approvedBy: userId,
      approvedAt: new Date(),
    },
  });

  return { data: updatedRecord };
};

export const deletePerDiemRecord = async (id: string, tenantId: string) => {
  const record = await prisma.perDiemRecord.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!record) {
    return { error: "NOT_FOUND" };
  }

  await prisma.perDiemRecord.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: {
      deletedAt: new Date(),
    },
  });

  return { data: true };
};
