import { prisma } from "@pillar/database";
import { generateSequence } from "../../../common/utils/sequence.util.js";

export const getInspections = async (
  projectId: string,
  tenantId: string,
  params: { status?: string; type?: string },
) => {
  const { status, type } = params;

  const inspections = await prisma.inspection.findMany({
    where: {
      projectId,
      tenantId,
      ...(status && { status }),
      ...(type && { inspectionType: type }),
    },
    include: {
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
    orderBy: [{ scheduledDate: "desc" }],
    take: 50,
  });

  return { data: inspections };
};

export const getInspectionById = async (id: string, tenantId: string) => {
  const inspection = await prisma.inspection.findFirst({
    where: { id, tenantId },
    include: {
      project: { select: { id: true, name: true } },
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  if (!inspection) {
    return { error: "NOT_FOUND" };
  }

  return { data: inspection };
};

export const createInspection = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  scheduledDate: string;
  title: string;
  inspectionType: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, scheduledDate: scheduledDateStr, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const inspectionNumber = await generateSequence(
    prisma,
    body.projectId,
    "INSPECTION",
    "INS",
  );

  const inspection = await prisma.inspection.create({
    data: {
      ...body,
      tenantId,
      inspectionNumber,
      title: params.title,
      inspectionType: params.inspectionType,
      scheduledDate: new Date(scheduledDateStr),
      createdBy: userId,
    },
    include: {
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: inspection };
};

export const updateInspection = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (data.scheduledDate) {
    updateData.scheduledDate = new Date(data.scheduledDate as string);
  }

  const result = await prisma.inspection.updateMany({
    where: { id, tenantId },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.inspection.findFirst({
    where: { id },
    include: {
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const completeInspection = async (
  id: string,
  tenantId: string,
  data: {
    result: "pass" | "fail" | "conditional_pass";
    findings?: string;
    deficiencies?: string;
    correctiveActions?: string;
    costImpact?: boolean;
    scheduleImpact?: boolean;
    estimatedCost?: number;
    delayDays?: number;
  },
) => {
  const status =
    data.result === "fail"
      ? "failed"
      : data.result === "conditional_pass"
        ? "needs_reinspection"
        : "passed";

  const result = await prisma.inspection.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["scheduled", "in_progress"] },
    },
    data: {
      status,
      result: data.result,
      completedDate: new Date(),
      findings: data.findings,
      deficiencies: data.deficiencies,
      correctiveActions: data.correctiveActions,
      costImpact: data.costImpact ?? false,
      scheduleImpact: data.scheduleImpact ?? false,
      estimatedCost: data.estimatedCost,
      delayDays: data.delayDays,
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.inspection.findFirst({
    where: { id },
    include: {
      project: { select: { id: true, name: true } },
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteInspection = async (id: string, tenantId: string) => {
  const result = await prisma.inspection.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
