import { prisma } from "@pillar/database";
import { generateSequence } from "../../../common/utils/sequence.util.js";

export const validateBudgetItemIds = async (
  tenantId: string,
  projectId: string,
  budgetItemIds: string[],
): Promise<boolean> => {
  if (budgetItemIds.length === 0) {
    return true;
  }

  const uniqueIds = Array.from(new Set(budgetItemIds));
  const validBudgetItems = await prisma.budgetItem.findMany({
    where: {
      id: { in: uniqueIds },
      tenantId,
      projectId,
    },
    select: { id: true },
  });

  return validBudgetItems.length === uniqueIds.length;
};

export const getProjectChangeOrders = async (
  projectId: string,
  tenantId: string,
  query: { status?: string },
) => {
  const { status } = query;

  const changeOrders = await prisma.changeOrder.findMany({
    where: {
      projectId,
      tenantId,
      ...(status && { status }),
    },
    include: {
      requester: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      items: {
        include: {
          budgetItem: {
            select: { id: true, category: true, description: true },
          },
        },
        where: { deletedAt: null },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const summary = {
    totalCount: changeOrders.length,
    totalEstimated: changeOrders.reduce(
      (sum, co) => sum + (Number(co.estimatedCost) || 0),
      0,
    ),
    totalApproved: changeOrders
      .filter((co) => co.status === "approved")
      .reduce(
        (sum, co) =>
          sum + (Number(co.approvedCost) || Number(co.estimatedCost) || 0),
        0,
      ),
    pendingCount: changeOrders.filter((co) =>
      ["draft", "submitted", "under_review"].includes(co.status),
    ).length,
    approvedCount: changeOrders.filter((co) => co.status === "approved").length,
    rejectedCount: changeOrders.filter((co) => co.status === "rejected").length,
  };

  return { data: { items: changeOrders, summary } };
};

export const getChangeOrderById = async (id: string, tenantId: string) => {
  const changeOrder = await prisma.changeOrder.findFirst({
    where: { id, tenantId },
    include: {
      project: { select: { id: true, name: true } },
      requester: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      items: {
        include: {
          budgetItem: {
            select: { id: true, category: true, description: true },
          },
        },
        orderBy: { createdAt: "asc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!changeOrder) {
    return { error: "NOT_FOUND" };
  }

  return { data: changeOrder };
};

export const createChangeOrder = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  title: string;
  description?: string;
  reason?: string;
  priority?: string;
  estimatedCost?: number | string;
  scheduleDays?: number | string;
  scheduleImpact?: boolean;
  drawingRef?: string;
  specSection?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  items?: any[];
  [key: string]: unknown;
}) => {
  const { tenantId, userId, projectId, items } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const isValidBudgetMapping = await validateBudgetItemIds(
    tenantId,
    projectId,
    (items ?? [])
      .map((item) => item.budgetItemId)
      .filter((budgetItemId): budgetItemId is string => !!budgetItemId),
  );

  if (!isValidBudgetMapping) {
    return { error: "INVALID_BUDGET_ITEM" };
  }

  const coNumber = await generateSequence(
    prisma,
    projectId,
    "CHANGE_ORDER",
    "CO",
  );

  const changeOrder = await prisma.$transaction(async (tx) => {
    const co = await tx.changeOrder.create({
      data: {
        tenantId,
        projectId,
        coNumber,
        title: params.title,
        description: params.description
          ? String(params.description)
          : undefined,
        reason: params.reason ? String(params.reason) : undefined,
        priority: params.priority ? String(params.priority) : "medium",
        estimatedCost: params.estimatedCost
          ? Number(params.estimatedCost)
          : undefined,
        scheduleDays: params.scheduleDays
          ? Number(params.scheduleDays)
          : undefined,
        scheduleImpact: Boolean(params.scheduleImpact),
        drawingRef: params.drawingRef ? String(params.drawingRef) : undefined,
        specSection: params.specSection
          ? String(params.specSection)
          : undefined,
        requestedBy: userId,
      },
    });

    if (items && items.length > 0) {
      await tx.changeOrderItem.createMany({
        data: items.map((item) => ({
          changeOrderId: co.id,
          tenantId,
          category: item.category,
          description: item.description,
          quantity: item.quantity ?? 1,
          unitCost: item.unitCost,
          totalCost: (item.quantity ?? 1) * item.unitCost,
          budgetItemId: item.budgetItemId,
          notes: item.notes,
        })),
      });
    }

    return tx.changeOrder.findUnique({
      where: { id: co.id },
      include: {
        requester: { select: { id: true, name: true } },
        items: { where: { deletedAt: null } },
      },
    });
  });

  return { data: changeOrder };
};

export const updateChangeOrder = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.changeOrder.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  if (!["draft", "submitted"].includes(existing.status)) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.changeOrder.update({
    where: { id },
    data,
    include: {
      requester: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      items: { where: { deletedAt: null } },
    },
  });

  return { data: updated };
};

export const submitChangeOrder = async (id: string, tenantId: string) => {
  const result = await prisma.changeOrder.updateMany({
    where: { id, tenantId, status: "draft" },
    data: { status: "submitted", submittedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.changeOrder.findFirst({
    where: { id },
    include: {
      requester: { select: { id: true, name: true } },
      items: { where: { deletedAt: null } },
    },
  });

  return { data: updated };
};

export const approveChangeOrder = async (
  id: string,
  tenantId: string,
  userId: string,
  data: { approvedCost?: number },
) => {
  const existing = await prisma.changeOrder.findFirst({
    where: { id, tenantId, status: { in: ["submitted", "under_review"] } },
    include: { items: { where: { deletedAt: null } } },
  });

  if (!existing) {
    return { error: "INVALID_STATE" };
  }

  await prisma.$transaction(async (tx) => {
    await tx.changeOrder.update({
      where: { id },
      data: {
        status: "approved",
        approvedCost: data.approvedCost ?? existing.estimatedCost ?? 0,
        approvedById: userId,
        approvedAt: new Date(),
        reviewedAt: new Date(),
      },
    });

    for (const item of existing.items) {
      if (item.budgetItemId) {
        await tx.budgetItem.updateMany({
          where: {
            id: item.budgetItemId,
            tenantId,
            projectId: existing.projectId,
          },
          data: { actualCost: { increment: Number(item.totalCost) } },
        });
      }
    }
  });

  const updated = await prisma.changeOrder.findFirst({
    where: { id },
    include: {
      requester: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      items: { where: { deletedAt: null } },
    },
  });

  return { data: updated };
};

export const rejectChangeOrder = async (
  id: string,
  tenantId: string,
  userId: string,
  data: { reason: string },
) => {
  const result = await prisma.changeOrder.updateMany({
    where: { id, tenantId, status: { in: ["submitted", "under_review"] } },
    data: {
      status: "rejected",
      rejectionReason: data.reason,
      approvedById: userId,
      rejectedAt: new Date(),
      reviewedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.changeOrder.findFirst({
    where: { id },
    include: {
      requester: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      items: { where: { deletedAt: null } },
    },
  });

  return { data: updated };
};

export const addChangeOrderItem = async (
  id: string,
  tenantId: string,
  data: {
    category: string;
    description: string;
    unitCost: number | string;
    quantity?: number | string;
    budgetItemId?: string;
    notes?: string;
  },
) => {
  const co = await prisma.changeOrder.findFirst({
    where: { id, tenantId, status: { in: ["draft", "submitted"] } },
  });

  if (!co) {
    return { error: "INVALID_STATE" };
  }

  if (data.budgetItemId) {
    const isValidBudgetItem = await validateBudgetItemIds(
      tenantId,
      co.projectId,
      [data.budgetItemId],
    );

    if (!isValidBudgetItem) {
      return { error: "INVALID_BUDGET_ITEM" };
    }
  }

  const quantity = data.quantity ? Number(data.quantity) : 1;
  const unitCost = Number(data.unitCost);
  const item = await prisma.changeOrderItem.create({
    data: {
      changeOrderId: id,
      tenantId,
      category: data.category,
      description: data.description,
      quantity,
      unitCost,
      totalCost: quantity * unitCost,
      budgetItemId: data.budgetItemId,
      notes: data.notes ? String(data.notes) : undefined,
    },
    include: {
      budgetItem: { select: { id: true, category: true, description: true } },
    },
  });

  const allItems = await prisma.changeOrderItem.findMany({
    where: { changeOrderId: id },
  });
  const totalEstimated = allItems.reduce(
    (sum: number, i: { totalCost: unknown }) => sum + Number(i.totalCost),
    0,
  );
  await prisma.changeOrder.update({
    where: { id },
    data: { estimatedCost: totalEstimated },
  });

  return { data: item };
};

export const removeChangeOrderItem = async (
  id: string,
  itemId: string,
  tenantId: string,
) => {
  const co = await prisma.changeOrder.findFirst({
    where: { id, tenantId, status: { in: ["draft", "submitted"] } },
  });

  if (!co) {
    return { error: "INVALID_STATE" };
  }

  const deleted = await prisma.changeOrderItem.deleteMany({
    where: { id: itemId, changeOrderId: id },
  });

  if (deleted.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const remaining = await prisma.changeOrderItem.findMany({
    where: { changeOrderId: id },
  });
  const totalEstimated = remaining.reduce(
    (sum, i) => sum + Number(i.totalCost),
    0,
  );
  await prisma.changeOrder.update({
    where: { id },
    data: { estimatedCost: totalEstimated },
  });

  return { data: true };
};

export const deleteChangeOrder = async (id: string, tenantId: string) => {
  const result = await prisma.changeOrder.deleteMany({
    where: { id, tenantId, status: "draft" },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  return { data: true };
};
