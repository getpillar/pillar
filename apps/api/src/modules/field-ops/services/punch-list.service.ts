import { prisma, runInTransaction } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";

export const getPunchListItems = async (
  projectId: string,
  tenantId: string,
  params: { status?: string; priority?: string },
) => {
  const { status, priority } = params;

  const items = await prisma.punchListItem.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(status && { status }),
      ...(priority && { priority }),
    },
    include: {
      assignedTo: { select: { id: true, name: true } },
      verifiedBy: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
    orderBy: [{ priority: "asc" }, { status: "asc" }, { createdAt: "desc" }],
    take: 50,
  });

  const now = new Date();
  const enriched = items.map((item) => ({
    ...item,
    isOverdue:
      item.dueDate &&
      item.dueDate < now &&
      !["resolved", "verified", "wont_fix"].includes(item.status),
  }));

  return { data: enriched };
};

export const getPunchListItemById = async (id: string, tenantId: string) => {
  const item = await prisma.punchListItem.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      assignedTo: { select: { id: true, name: true } },
      verifiedBy: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  if (!item) {
    return { error: "NOT_FOUND" };
  }

  return { data: item };
};

export const createPunchListItem = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  title: string;
  dueDate?: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, dueDate: dueDateStr, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const item = await runInTransaction(async (tx) => {
    const itemNumber = await generateSequence(
      tx,
      body.projectId,
      "PUNCH_LIST",
      "PL",
      3,
    );

    return tx.punchListItem.create({
      data: {
        ...body,
        tenantId,
        itemNumber,
        title: params.title,
        dueDate: dueDateStr ? new Date(dueDateStr) : undefined,
        createdBy: userId,
      },
      include: {
        assignedTo: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true } },
      },
    });
  });

  return { data: item };
};

export const updatePunchListItem = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (data.dueDate) updateData.dueDate = new Date(data.dueDate as string);

  const result = await prisma.punchListItem.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.punchListItem.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      assignedTo: { select: { id: true, name: true } },
      verifiedBy: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const resolvePunchListItem = async (
  id: string,
  tenantId: string,
  resolution: string,
) => {
  const result = await prisma.punchListItem.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["open", "in_progress"] },
      deletedAt: null,
    },
    data: {
      status: "resolved",
      resolution,
      resolvedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.punchListItem.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      assignedTo: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  // Auto-schedule re-inspection if this punch list item was auto-created from a failed inspection
  if (updated && updated.title.startsWith("Deficiency from")) {
    const match = updated.title.match(/\((INS-[^)]+)\)/);
    const insNum = match ? match[1] : null;

    if (insNum) {
      const linkedInspection = await prisma.inspection.findFirst({
        where: {
          tenantId,
          projectId: updated.projectId,
          inspectionNumber: insNum,
          status: { in: ["failed", "needs_reinspection"] },
        },
      });

      if (linkedInspection) {
        const reInspectionDate = new Date();
        reInspectionDate.setDate(reInspectionDate.getDate() + 3);

        await prisma.inspection.update({
          where: { id: linkedInspection.id },
          data: {
            status: "scheduled",
            scheduledDate: reInspectionDate,
            result: null,
            findings: `[Auto Re-Inspection]: Triggered by resolution of Punch List #${updated.itemNumber}`,
          },
        });
      }
    }
  }

  return {
    data: updated
      ? {
          ...updated,
          resolutionNotes: updated.resolution,
        }
      : updated,
  };
};

export const verifyPunchListItem = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const result = await prisma.punchListItem.updateMany({
    where: {
      id,
      tenantId,
      status: "resolved",
      deletedAt: null,
    },
    data: {
      status: "verified",
      verifiedById: userId,
      verifiedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.punchListItem.findFirst({
    where: { id, tenantId },
    include: {
      assignedTo: { select: { id: true, name: true } },
      verifiedBy: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deletePunchListItem = async (id: string, tenantId: string) => {
  const result = await prisma.punchListItem.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
