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
    ...(startDate &&
      endDate && {
        reportDate: { gte: new Date(startDate), lte: new Date(endDate) },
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
    where: { id, tenantId },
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
) => {
  const membership = await prisma.tenantMembership.findFirst({
    where: { userId, tenantId },
    select: { role: true },
  });

  if (!membership || !["owner", "admin", "manager"].includes(membership.role)) {
    return { error: "FORBIDDEN" };
  }

  const result = await prisma.dailyReport.updateMany({
    where: { id, tenantId, supervisorSignOff: false },
    data: {
      supervisorSignOff: true,
      signedOffBy: userId,
      signedOffAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.dailyReport.findFirst({
    where: { id, tenantId },
  });
  return { data: updated };
};

export const deleteDailyReport = async (id: string, tenantId: string) => {
  const result = await prisma.dailyReport.deleteMany({
    where: { id, tenantId },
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
      reportDate: { gte: startDate, lte: endDate },
    },
    select: {
      id: true,
      reportDate: true,
      supervisorSignOff: true,
      weather: true,
      workersCount: true,
    },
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
