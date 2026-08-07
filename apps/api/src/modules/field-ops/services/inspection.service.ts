import { prisma } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";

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
  const existing = await prisma.inspection.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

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
      status: { in: ["scheduled", "in_progress", "needs_reinspection"] },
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

  // If inspection failed or passed conditionally, auto-generate a Punch List deficiency item
  if (data.result === "fail" || data.result === "conditional_pass") {
    const itemNumber = await generateSequence(
      prisma,
      existing.projectId,
      "PUNCH_LIST",
      "PL",
    );

    await prisma.punchListItem.create({
      data: {
        tenantId,
        projectId: existing.projectId,
        itemNumber,
        title: `Deficiency from ${existing.title} (${existing.inspectionNumber})`,
        description:
          data.deficiencies ||
          data.findings ||
          "Inspection failed acceptance criteria.",
        category: existing.inspectionType || "general",
        priority: data.result === "fail" ? "high" : "medium",
        status: "open",
        location: existing.location,
        drawingRef: existing.drawingRef,
        subcontractorId: existing.subcontractorId,
        createdBy: existing.createdBy,
      },
    });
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

export const requestReinspection = async (
  id: string,
  tenantId: string,
  _userId: string,
  data: { scheduledDate: string; notes?: string },
) => {
  const existing = await prisma.inspection.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  if (!["failed", "needs_reinspection"].includes(existing.status)) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.inspection.update({
    where: { id },
    data: {
      status: "scheduled",
      scheduledDate: new Date(data.scheduledDate),
      result: null,
      findings: data.notes
        ? `[Re-inspection Note]: ${data.notes}`
        : existing.findings,
    },
    include: {
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const getProjectCOReadiness = async (
  projectId: string,
  tenantId: string,
) => {
  const [permits, inspections, punchItems, finalInspection] = await Promise.all(
    [
      prisma.permit.findMany({
        where: { projectId, tenantId, deletedAt: null },
      }),
      prisma.inspection.findMany({
        where: { projectId, tenantId, deletedAt: null },
      }),
      prisma.punchListItem.findMany({
        where: { projectId, tenantId, deletedAt: null },
      }),
      prisma.inspection.findFirst({
        where: {
          projectId,
          tenantId,
          inspectionType: "final",
          deletedAt: null,
        },
      }),
    ],
  );

  // 1. Permits score
  const totalPermits = permits.length;
  const approvedPermits = permits.filter((p) => p.status === "approved").length;
  const permitsScore =
    totalPermits > 0 ? (approvedPermits / totalPermits) * 100 : 100;

  // 2. Inspections score
  const totalInspections = inspections.length;
  const passedInspections = inspections.filter(
    (i) => i.status === "passed",
  ).length;
  const inspectionsScore =
    totalInspections > 0 ? (passedInspections / totalInspections) * 100 : 100;

  // 3. Punch List score
  const totalPunchItems = punchItems.length;
  const closedPunchItems = punchItems.filter((p) =>
    ["resolved", "verified"].includes(p.status),
  ).length;
  const punchListScore =
    totalPunchItems > 0 ? (closedPunchItems / totalPunchItems) * 100 : 100;

  // 4. Final Inspection score
  const finalScore =
    finalInspection && finalInspection.status === "passed" ? 100 : 0;

  // Overall Weighted Score: 30% Permits + 40% Inspections + 20% Punch List + 10% Final Inspection
  const coReadinessScore = Math.round(
    permitsScore * 0.3 +
      inspectionsScore * 0.4 +
      punchListScore * 0.2 +
      finalScore * 0.1,
  );

  const blockers: string[] = [];
  if (approvedPermits < totalPermits) {
    blockers.push(
      `${totalPermits - approvedPermits} permit(s) pending approval.`,
    );
  }
  if (passedInspections < totalInspections) {
    blockers.push(
      `${totalInspections - passedInspections} inspection(s) not passed.`,
    );
  }
  if (closedPunchItems < totalPunchItems) {
    blockers.push(
      `${totalPunchItems - closedPunchItems} open punch list deficiency item(s).`,
    );
  }
  if (!finalInspection || finalInspection.status !== "passed") {
    blockers.push("Final inspection has not passed.");
  }

  return {
    data: {
      score: coReadinessScore,
      breakdown: {
        permits: {
          total: totalPermits,
          approved: approvedPermits,
          score: Math.round(permitsScore),
        },
        inspections: {
          total: totalInspections,
          passed: passedInspections,
          score: Math.round(inspectionsScore),
        },
        punchList: {
          total: totalPunchItems,
          closed: closedPunchItems,
          score: Math.round(punchListScore),
        },
        finalInspectionPassed: finalInspection?.status === "passed",
      },
      blockers,
    },
  };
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
