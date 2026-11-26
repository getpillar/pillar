import { runInTransaction, prisma } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";

export const getFipChecklists = async (
  projectId: string,
  tenantId: string,
  params: { status?: string; trade?: string },
) => {
  const { status, trade } = params;

  const checklists = await prisma.fipChecklist.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(status && { status }),
      ...(trade && { trade }),
    },
    include: {
      creator: { select: { name: true } },
      inspector: { select: { name: true } },
      _count: {
        select: { items: true },
      },
      items: {
        select: { result: true },
        where: { deletedAt: null },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const formattedChecklists = checklists.map((c) => {
    const passedItems = c.items.filter(
      (i) => i.result === "pass" || i.result === "na",
    ).length;
    const failedItems = c.items.filter((i) => i.result === "fail").length;
    const pendingItems = c.items.filter((i) => i.result === "pending").length;

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { items, ...rest } = c;
    return {
      ...rest,
      stats: {
        total: c._count.items,
        passed: passedItems,
        failed: failedItems,
        pending: pendingItems,
      },
    };
  });

  return { data: formattedChecklists };
};

export const getFipChecklistSummary = async (
  projectId: string,
  tenantId: string,
) => {
  const checklists = await prisma.fipChecklist.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
    },
    select: {
      status: true,
    },
    take: 500,
  });

  const summary = {
    total: checklists.length,
    passed: checklists.filter((c) => c.status === "passed").length,
    failed: checklists.filter((c) => c.status === "failed").length,
    inProgress: checklists.filter((c) => c.status === "in_progress").length,
    needsCorrection: checklists.filter((c) => c.status === "needs_correction")
      .length,
    draft: checklists.filter((c) => c.status === "draft").length,
  };

  return { data: summary };
};

export const getFipChecklistById = async (id: string, tenantId: string) => {
  const checklist = await prisma.fipChecklist.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
    include: {
      creator: { select: { name: true } },
      inspector: { select: { name: true } },
      items: {
        orderBy: { sortOrder: "asc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!checklist) {
    return { error: "NOT_FOUND" };
  }

  return { data: checklist };
};

export const createFipChecklist = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  title: string;
  trade?: string;
  location?: string;
  drawingRef?: string;
  specSection?: string;
  notes?: string;
  items: Array<{ title: string; description?: string }>;
}) => {
  const { tenantId, userId, projectId, items, ...body } = params;

  const checklist = await runInTransaction(async (tx) => {
    const checklistNumber = await generateSequence(
      tx,
      projectId,
      "FIP_CHECKLIST",
      "FIP",
      3,
    );

    const created = await tx.fipChecklist.create({
      data: {
        tenantId,
        projectId,
        checklistNumber,
        ...body,
        trade: String(params.trade || ""),
        createdBy: userId,
        items: {
          create: items.map((item, index) => ({
            tenantId,
            title: item.title,
            description: item.description,
            sortOrder: index,
            result: "pending",
          })),
        },
      },
      include: {
        items: { where: { deletedAt: null } },
      },
    });
    return created;
  });

  return { data: checklist };
};

export const updateFipChecklist = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const result = await prisma.fipChecklist.updateMany({
    where: {
      id,
      tenantId,
    },
    data,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.fipChecklist.findFirst({
    where: { id, tenantId },
  });

  return { data: updated };
};

export const updateFipChecklistItem = async (
  id: string,
  itemId: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const checklist = await prisma.fipChecklist.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
  });

  if (!checklist) {
    return { error: "NOT_FOUND" };
  }

  if (checklist.status === "draft") {
    await prisma.fipChecklist.update({
      where: { id, tenantId },
      data: { status: "in_progress" },
    });
  }

  const {
    id: _blockedId,
    tenantId: _blockedTenantId,
    checklistId: _blockedChecklistId,
    deletedAt: _blockedDeletedAt,
    ...safeData
  } = data;

  const result = await prisma.fipChecklistItem.updateMany({
    where: {
      id: itemId,
      checklistId: id,
      tenantId,
    },
    data: {
      ...safeData,
      ...(safeData.notes !== undefined ? { notes: safeData.notes } : {}),
    },
  });

  if (result.count === 0) {
    return { error: "ITEM_NOT_FOUND" };
  }

  const updatedItem = await prisma.fipChecklistItem.findFirst({
    where: { id: itemId, tenantId },
  });

  return { data: updatedItem };
};

export const completeFipChecklist = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const checklist = await prisma.fipChecklist.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
    include: {
      items: { where: { deletedAt: null } },
    },
  });

  if (!checklist) {
    return { error: "NOT_FOUND" };
  }

  const hasPendingItems = checklist.items.some(
    (item) => item.result === "pending",
  );
  if (hasPendingItems) {
    return { error: "VALIDATION_ERROR" };
  }

  const hasFailedItems = checklist.items.some((item) => item.result === "fail");
  const finalStatus = hasFailedItems ? "failed" : "passed";

  const updated = await prisma.fipChecklist.update({
    where: { id, tenantId },
    data: {
      status: finalStatus,
      inspectedBy: userId,
      inspectedAt: new Date(),
    },
  });

  return { data: updated };
};

export const deleteFipChecklist = async (id: string, tenantId: string) => {
  const result = await prisma.fipChecklist.deleteMany({
    where: {
      id,
      tenantId,
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
