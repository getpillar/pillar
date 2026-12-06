import { prisma } from "@pillar/database";
import { reportsQueue } from "@/common/queues.js";
import { storageService } from "@/common/services/storage.service.js";
import type { CreateOwnerReportInput, OwnerReportsQuery } from "@pillar/shared";

/**
 * List Owner Weekly Reports for a project with tenant scoping,
 * status filtering, and pagination.
 */
export const getOwnerReports = async (
  tenantId: string,
  projectId: string,
  query?: OwnerReportsQuery,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const page = query?.page;
  const limit = query?.limit ?? 50;

  const where = {
    tenantId,
    projectId,
    deletedAt: null,
    ...(query?.status && { status: query.status }),
  };

  const reports = await prisma.ownerWeeklyReport.findMany({
    where,
    orderBy: { createdAt: "desc" },
    ...(page ? { skip: (page - 1) * limit, take: limit } : { take: limit }),
  });

  const resolvedReports = await Promise.all(
    reports.map(async (report) => ({
      ...report,
      documentUrl: await storageService.resolveDocumentUrl(report.documentUrl),
    })),
  );

  return { data: resolvedReports };
};

/**
 * Retrieve a single Owner Weekly Report by ID scoped to project and tenant.
 */
export const getOwnerReportById = async (
  tenantId: string,
  projectId: string,
  reportId: string,
) => {
  const report = await prisma.ownerWeeklyReport.findFirst({
    where: { id: reportId, tenantId, projectId, deletedAt: null },
  });

  if (!report) {
    return { error: "NOT_FOUND" as const };
  }

  return {
    data: {
      ...report,
      documentUrl: await storageService.resolveDocumentUrl(report.documentUrl),
    },
  };
};

/**
 * Create a draft Owner Weekly Report and enqueue background generation.
 */
export const createOwnerReport = async (
  tenantId: string,
  projectId: string,
  data: CreateOwnerReportInput,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const startDate = new Date(data.startDate);
  const endDate = new Date(data.endDate);

  const report = await prisma.ownerWeeklyReport.create({
    data: {
      tenantId,
      projectId,
      startDate,
      endDate,
      status: "GENERATING",
    },
  });

  await reportsQueue.add("generate-owner-report", {
    tenantId,
    projectId,
    reportId: report.id,
    startDate,
    endDate,
  });

  return {
    data: {
      id: report.id,
      status: "DRAFT_PENDING",
    },
  };
};

/**
 * Soft-delete an Owner Weekly Report.
 */
export const deleteOwnerReport = async (
  tenantId: string,
  projectId: string,
  reportId: string,
) => {
  const result = await prisma.ownerWeeklyReport.updateMany({
    where: { id: reportId, tenantId, projectId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};
