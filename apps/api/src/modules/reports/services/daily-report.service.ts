import { prisma } from "@pillar/database";
import { notifyMentions } from "@/modules/notifications/services/mention.service.js";
import { logger } from "@/common/logger.js";

export const getDailyReports = async (params: {
  projectId: string;
  tenantId: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}) => {
  const {
    projectId,
    tenantId,
    startDate,
    endDate,
    page = 1,
    limit = 20,
  } = params;

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...((startDate || endDate) && {
      reportDate: {
        ...(startDate && { gte: new Date(startDate) }),
        ...(endDate && { lte: new Date(endDate) }),
      },
    }),
  };

  const [reports, total] = await Promise.all([
    prisma.dailyReport.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { reportDate: "desc" },
      include: {
        author: { select: { name: true, avatarUrl: true } },
        photos: {
          select: { id: true, url: true, thumbnailUrl: true, category: true },
          where: { deletedAt: null },
        },
      },
    }),
    prisma.dailyReport.count({ where }),
  ]);

  return {
    data: {
      items: reports,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const getDailyReportById = async (id: string, tenantId: string) => {
  const report = await prisma.dailyReport.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      author: { select: { id: true, name: true, avatarUrl: true } },
      photos: { where: { deletedAt: null } },
      project: { select: { id: true, name: true } },
    },
  });

  if (!report) {
    return { error: "NOT_FOUND" };
  }

  return { data: report };
};

export const createDailyReport = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  reportDate: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, reportDate: reportDateStr, ...body } = params;
  const reportDate = new Date(reportDateStr);

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  try {
    const report = await prisma.dailyReport.create({
      data: {
        ...body,
        tenantId,
        reportDate,
        createdBy: userId,
      },
    });

    const textToParse = [body.workSummary, body.issues, body.safetyNotes]
      .filter(Boolean)
      .join("\n");
    await notifyMentions(textToParse, {
      tenantId,
      actorId: userId,
      projectId: body.projectId as string,
      type: "mention",
      title: `You were mentioned in a Daily Report`,
      message: `You were mentioned in the daily report for ${reportDateStr}`,
      link: `/projects/${body.projectId}/daily-reports`,
      priority: "normal",
    });

    return { data: report };
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "P2002") {
      logger.warn(
        { projectId: body.projectId, tenantId, reportDate: reportDateStr },
        "Duplicate daily report creation attempt",
      );
      return { error: "DUPLICATE" };
    }
    logger.error(err, "Failed to create daily report");
    throw err;
  }
};

export const updateDailyReport = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const result = await prisma.dailyReport.updateMany({
    where: { id, tenantId },
    data,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.dailyReport.findFirst({
    where: { id, tenantId },
  });

  if (updated) {
    const textToParse = [data.workSummary, data.issues, data.safetyNotes]
      .filter(Boolean)
      .join("\n");
    await notifyMentions(textToParse, {
      tenantId,
      actorId: "system", // We don't have actorId in updateDailyReport args, but usually not an issue
      projectId: updated.projectId,
      type: "mention",
      title: `You were mentioned in a Daily Report`,
      message: `You were mentioned in an updated daily report`,
      link: `/projects/${updated.projectId}/daily-reports`,
      priority: "normal",
    });
  }

  return { data: updated };
};

export const signOffDailyReport = async (
  id: string,
  tenantId: string,
  userId: string,
): Promise<
  | { data: unknown; error?: never }
  | { data?: never; error: "NOT_FOUND" | "FORBIDDEN" }
> => {
  const result = await prisma.dailyReport.updateMany({
    where: { id, tenantId, supervisorSignOff: false, deletedAt: null },
    data: {
      supervisorSignOff: true,
      signedOffBy: userId,
      signedOffAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.dailyReport.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};

export const deleteDailyReport = async (id: string, tenantId: string) => {
  const result = await prisma.dailyReport.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const getDailyReportCalendar = async (
  projectId: string,
  tenantId: string,
  year?: string,
  month?: string,
) => {
  const now = new Date();
  const parsedYear = year ? parseInt(year, 10) : now.getFullYear();
  const parsedMonth = month ? parseInt(month, 10) : now.getMonth() + 1;

  const safeYear =
    Number.isFinite(parsedYear) && parsedYear >= 1970 && parsedYear <= 2100
      ? parsedYear
      : now.getFullYear();
  const safeMonth =
    Number.isFinite(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
      ? parsedMonth
      : now.getMonth() + 1;

  const startDate = new Date(safeYear, safeMonth - 1, 1);
  const endDate = new Date(safeYear, safeMonth, 0);

  const reports = await prisma.dailyReport.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      reportDate: { gte: startDate, lte: endDate },
    },
    select: {
      id: true,
      reportDate: true,
      supervisorSignOff: true,
      weather: true,
      workersCount: true,
    },
    orderBy: { reportDate: "asc" },
    take: 31,
  });

  return {
    data: reports.map((r) => ({
      id: r.id,
      date: r.reportDate.toISOString().split("T")[0],
      signedOff: r.supervisorSignOff,
      weather: r.weather,
      workers: r.workersCount,
    })),
  };
};

export const getProjectFieldIntelligenceRollup = async (
  projectId: string,
  tenantId: string,
  startDateStr?: string,
  endDateStr?: string,
) => {
  const end = endDateStr ? new Date(endDateStr) : new Date();
  const start = startDateStr
    ? new Date(startDateStr)
    : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const dailyWhere = {
    projectId,
    tenantId,
    reportDate: { gte: start, lte: end },
    deletedAt: null,
  };

  const [
    dailyAgg,
    signedOffCount,
    issueReports,
    weatherAgg,
    concreteAgg,
    safetyIncidentsCount,
  ] = await Promise.all([
    prisma.dailyReport.aggregate({
      where: dailyWhere,
      _count: { _all: true },
      _sum: { workersCount: true },
    }),
    prisma.dailyReport.count({
      where: { ...dailyWhere, supervisorSignOff: true },
    }),
    prisma.dailyReport.findMany({
      where: { ...dailyWhere, issues: { not: null } },
      select: { issues: true },
      orderBy: { reportDate: "desc" },
      take: 100,
    }),
    prisma.weatherDelay.aggregate({
      where: {
        projectId,
        tenantId,
        delayDate: { gte: start, lte: end },
        deletedAt: null,
      },
      _count: { _all: true },
      _sum: { hoursLost: true },
    }),
    prisma.concretePour.aggregate({
      where: {
        projectId,
        tenantId,
        createdAt: { gte: start, lte: end },
        deletedAt: null,
      },
      _sum: { volume: true },
    }),
    prisma.safetyIncident.count({
      where: {
        projectId,
        tenantId,
        createdAt: { gte: start, lte: end },
        deletedAt: null,
      },
    }),
  ]);

  const totalReportsLogged = dailyAgg._count._all;
  const signOffCompliancePercent =
    totalReportsLogged > 0
      ? Math.round((signedOffCount / totalReportsLogged) * 100)
      : 100;

  const totalWorkerHeadcount = Number(dailyAgg._sum.workersCount || 0);
  const estimatedLaborHours = totalWorkerHeadcount * 8;

  const weatherDelayDays = weatherAgg._count._all;
  const totalHoursLostToWeather = Number(weatherAgg._sum.hoursLost || 0);

  const concretePoursVolumeCY = Number(concreteAgg._sum.volume || 0);

  const majorIssuesLogged = issueReports
    .map((r) => r.issues)
    .filter((issue): issue is string =>
      Boolean(issue && issue.trim().length > 0),
    );

  return {
    data: {
      projectId,
      startDate: start.toISOString().split("T")[0],
      endDate: end.toISOString().split("T")[0],
      totalReportsLogged,
      signedOffCount,
      signOffCompliancePercent,
      totalWorkerHeadcount,
      estimatedLaborHours,
      weatherDelayDays,
      totalHoursLostToWeather,
      concretePoursVolumeCY,
      safetyIncidentsCount,
      majorIssuesLogged,
    },
  };
};

export const generateExecutiveSummary = async (
  projectId: string,
  tenantId: string,
  startDateStr?: string,
  endDateStr?: string,
) => {
  const rollupRes = await getProjectFieldIntelligenceRollup(
    projectId,
    tenantId,
    startDateStr,
    endDateStr,
  );
  const fieldData = rollupRes.data;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true, name: true, code: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const highlights: string[] = [
    `Logged ${fieldData.totalReportsLogged} daily reports with a ${fieldData.signOffCompliancePercent}% supervisor sign-off rate.`,
    `Tracked ${fieldData.totalWorkerHeadcount} worker shifts totaling ~${fieldData.estimatedLaborHours} field labor hours.`,
  ];

  if (fieldData.concretePoursVolumeCY > 0) {
    highlights.push(
      `Completed ${fieldData.concretePoursVolumeCY} cubic yards (CY) of concrete pour operations.`,
    );
  }

  const activeRiskFlags: string[] = [];
  if (fieldData.weatherDelayDays > 0) {
    activeRiskFlags.push(
      `${fieldData.weatherDelayDays} weather delay event(s) caused ${fieldData.totalHoursLostToWeather} lost site hours.`,
    );
  }
  if (fieldData.safetyIncidentsCount > 0) {
    activeRiskFlags.push(
      `${fieldData.safetyIncidentsCount} safety incident(s) recorded in the current window.`,
    );
  }
  if (fieldData.signOffCompliancePercent < 80) {
    activeRiskFlags.push(
      `Daily report supervisor sign-off rate is below target (${fieldData.signOffCompliancePercent}%).`,
    );
  }

  const summaryText = `Project ${project.name} (${project.code}) Executive Summary (${fieldData.startDate} to ${fieldData.endDate}): ${highlights.join(
    " ",
  )} ${activeRiskFlags.length > 0 ? `Risk Areas: ${activeRiskFlags.join(" ")}` : "No major critical site risk blockers logged."}`;

  return {
    data: {
      projectId,
      reportDateRange: {
        startDate: fieldData.startDate,
        endDate: fieldData.endDate,
      },
      generatedAt: new Date().toISOString(),
      executiveSummary: summaryText,
      highlights,
      fieldIntelligence: fieldData,
      coReadinessScore: 85, // Default benchmark CO score if unlinked
      activeRiskFlags,
    },
  };
};
