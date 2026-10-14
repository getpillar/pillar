import { runInTransaction, prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import type { CreateChangeOrderInput } from "@pillar/shared";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { recalculateBudgetItemActualCost } from "@/modules/budget/services/budget-recalc.service.js";
import { calculateChangeOrderSummary } from "@/modules/change-orders/domain/change-order.rules.js";
import { notifyUsers } from "@/common/integrations/notifications.js";
import type { ListProjectChangeOrdersQuery } from "@/modules/change-orders/schemas/change-order.schema.js";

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
      deletedAt: null,
    },
    select: { id: true },
  });

  return validBudgetItems.length === uniqueIds.length;
};

export const getProjectChangeOrders = async (
  projectId: string,
  tenantId: string,
  query: Partial<ListProjectChangeOrdersQuery> = {},
) => {
  const { status, changeOrderType, search } = query;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const where: Prisma.ChangeOrderWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(status && { status }),
    ...(changeOrderType && { changeOrderType }),
    ...(search && {
      OR: [
        { title: { contains: search, mode: "insensitive" } },
        { coNumber: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const [allForSummary, changeOrders, total] = await Promise.all([
    prisma.changeOrder.findMany({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
      },
      select: {
        status: true,
        estimatedCost: true,
        approvedCost: true,
      },
    }),
    prisma.changeOrder.findMany({
      where,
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
          take: 50,
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.changeOrder.count({ where }),
  ]);

  const summary = calculateChangeOrderSummary(allForSummary);

  return {
    data: { items: changeOrders, summary },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getProjectBudgetVariance = async (
  projectId: string,
  tenantId: string,
) => {
  const [budgetItems, approvedCOs, pendingCOs] = await Promise.all([
    prisma.budgetItem.findMany({
      where: { projectId, tenantId, deletedAt: null },
    }),
    prisma.changeOrder.aggregate({
      where: { projectId, tenantId, status: "approved", deletedAt: null },
      _sum: { approvedCost: true },
    }),
    prisma.changeOrder.aggregate({
      where: {
        projectId,
        tenantId,
        status: { in: ["submitted", "under_review"] },
        deletedAt: null,
      },
      _sum: { estimatedCost: true },
    }),
  ]);

  const originalBudget = budgetItems.reduce(
    (acc, item) => acc + Number(item.estimatedCost),
    0,
  );
  const actualCost = budgetItems.reduce(
    (acc, item) => acc + Number(item.actualCost),
    0,
  );

  const netApprovedCOs = Number(approvedCOs._sum.approvedCost || 0);
  const pendingCOsAmount = Number(pendingCOs._sum.estimatedCost || 0);
  const revisedBudget = originalBudget + netApprovedCOs;
  const projectedVariance = revisedBudget - actualCost;

  return {
    data: {
      originalBudget,
      netApprovedCOs,
      pendingCOsAmount,
      revisedBudget,
      actualCost,
      projectedVariance,
    },
  };
};

export const getChangeOrderById = async (
  id: string,
  tenantId: string,
  options?: { itemPage?: number; itemLimit?: number },
) => {
  const itemLimit = Math.min(100, Math.max(1, options?.itemLimit ?? 50));
  const itemPage = Math.max(1, options?.itemPage ?? 1);
  const skip = (itemPage - 1) * itemLimit;

  const changeOrder = await prisma.changeOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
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
        skip,
        take: itemLimit,
      },
      _count: {
        select: {
          items: { where: { deletedAt: null } },
        },
      },
    },
  });

  if (!changeOrder) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: changeOrder };
};

export const getChangeOrderItems = async (
  changeOrderId: string,
  tenantId: string,
  options?: { page?: number; limit?: number },
) => {
  const changeOrder = await prisma.changeOrder.findFirst({
    where: { id: changeOrderId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!changeOrder) {
    return { error: "NOT_FOUND" as const };
  }

  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const skip = (page - 1) * limit;

  const where = {
    changeOrderId,
    tenantId,
    deletedAt: null,
  };

  const [items, total] = await Promise.all([
    prisma.changeOrderItem.findMany({
      where,
      include: {
        budgetItem: {
          select: { id: true, category: true, description: true },
        },
      },
      orderBy: { createdAt: "asc" },
      skip,
      take: limit,
    }),
    prisma.changeOrderItem.count({ where }),
  ]);

  return {
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const createChangeOrder = async (
  params: CreateChangeOrderInput & {
    tenantId: string;
    userId: string;
  },
) => {
  const { tenantId, userId, projectId, items } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const isValidBudgetMapping = await validateBudgetItemIds(
    tenantId,
    projectId,
    (items ?? [])
      .map((item) => item.budgetItemId)
      .filter((budgetItemId): budgetItemId is string => !!budgetItemId),
  );

  if (!isValidBudgetMapping) {
    return { error: "INVALID_BUDGET_ITEM" as const };
  }

  const changeOrder = await runInTransaction(async (tx) => {
    const coNumber = await generateSequence(
      tx,
      projectId,
      "CHANGE_ORDER",
      "CO",
      3,
    );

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
        changeOrderType: params.changeOrderType
          ? String(params.changeOrderType)
          : "pco",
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

    return tx.changeOrder.findFirst({
      where: { id: co.id, tenantId, deletedAt: null },
      include: {
        requester: { select: { id: true, name: true } },
        items: { where: { deletedAt: null } },
      },
    });
  });

  return { data: changeOrder };
};

export interface UpdateChangeOrderDTO {
  title?: string;
  description?: string;
  reason?: string;
  changeOrderType?: "pco" | "cor" | "oco" | "cco";
  priority?: "low" | "medium" | "high" | "urgent";
  estimatedCost?: number;
  scheduleDays?: number;
  scheduleImpact?: boolean;
  drawingRef?: string;
  specSection?: string;
  subcontractorId?: string | null;
}

export const updateChangeOrder = async (
  id: string,
  tenantId: string,
  data: UpdateChangeOrderDTO,
) => {
  const existing = await prisma.changeOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (!["draft", "submitted"].includes(existing.status)) {
    return { error: "INVALID_STATE" as const };
  }

  // Field allowlisting (H-2) to prevent mass assignment of sensitive/state fields
  const updatePayload: Prisma.ChangeOrderUpdateInput = {};

  if (typeof data.title === "string") updatePayload.title = data.title;
  if (data.description !== undefined)
    updatePayload.description = data.description;
  if (data.reason !== undefined) updatePayload.reason = data.reason;
  if (typeof data.changeOrderType === "string")
    updatePayload.changeOrderType = data.changeOrderType;
  if (typeof data.priority === "string") updatePayload.priority = data.priority;
  if (typeof data.estimatedCost === "number")
    updatePayload.estimatedCost = data.estimatedCost;
  if (typeof data.scheduleDays === "number")
    updatePayload.scheduleDays = data.scheduleDays;
  if (typeof data.scheduleImpact === "boolean")
    updatePayload.scheduleImpact = data.scheduleImpact;
  if (data.drawingRef !== undefined) updatePayload.drawingRef = data.drawingRef;
  if (data.specSection !== undefined)
    updatePayload.specSection = data.specSection;
  if (data.subcontractorId !== undefined) {
    updatePayload.subcontractor = data.subcontractorId
      ? { connect: { id: data.subcontractorId } }
      : { disconnect: true };
  }

  await prisma.changeOrder.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updatePayload,
  });

  const updated = await prisma.changeOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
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
    where: { id, tenantId, status: "draft", deletedAt: null },
    data: { status: "submitted", submittedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" as const };
  }

  const updated = await prisma.changeOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      requester: { select: { id: true, name: true } },
      items: { where: { deletedAt: null } },
    },
  });

  if (updated) {
    const tenantMemberships = await prisma.tenantMembership.findMany({
      where: { tenantId, role: { in: ["owner", "admin"] } },
      select: { userId: true },
    });
    const adminUserIds = tenantMemberships.map((m) => m.userId);

    if (adminUserIds.length > 0) {
      await notifyUsers(prisma, {
        tenantId,
        actorId: updated.requestedBy || undefined,
        userIds: adminUserIds,
        type: "change_order_submitted",
        title: `Change Order Submitted: ${updated.coNumber}`,
        message: `Change Order #${updated.coNumber} ("${updated.title}") was submitted for review.`,
        link: `/projects/${updated.projectId}/change-orders`,
        preferenceKey: "notifyChangeOrder",
      });
    }
  }

  return { data: updated };
};

export const approveChangeOrder = async (
  id: string,
  tenantId: string,
  userId: string,
  data: { approvedCost?: number },
) => {
  const existing = await prisma.changeOrder.findFirst({
    where: {
      id,
      tenantId,
      status: { in: ["submitted", "under_review"] },
      deletedAt: null,
    },
    include: { items: { where: { deletedAt: null } } },
  });

  if (!existing) {
    return { error: "INVALID_STATE" as const };
  }

  await runInTransaction(async (tx) => {
    await tx.changeOrder.updateMany({
      where: { id, tenantId },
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
        await recalculateBudgetItemActualCost(tx, item.budgetItemId, tenantId);
      }
    }

    // Sync total approved change orders into draft/submitted PaymentApplications
    const approvedCOs = await tx.changeOrder.aggregate({
      where: {
        projectId: existing.projectId,
        tenantId,
        status: "approved",
        deletedAt: null,
      },
      _sum: { approvedCost: true },
    });

    const netChange = Number(approvedCOs._sum.approvedCost || 0);

    const openApps = await tx.paymentApplication.findMany({
      where: {
        projectId: existing.projectId,
        tenantId,
        status: { in: ["draft", "submitted"] },
        deletedAt: null,
      },
    });

    for (const app of openApps) {
      const originalContractSum = Number(app.originalContractSum);
      const contractSumToDate = originalContractSum + netChange;
      const totalEarnedLessRetainage = Number(app.totalEarnedLessRetainage);
      const balanceToFinish = contractSumToDate - totalEarnedLessRetainage;

      await tx.paymentApplication.updateMany({
        where: { id: app.id, tenantId },
        data: {
          netChangeByChangeOrders: netChange,
          contractSumToDate,
          balanceToFinish,
        },
      });
    }
  });

  const updated = await prisma.changeOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      requester: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      items: { where: { deletedAt: null } },
    },
  });

  if (updated && updated.requestedBy) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: [updated.requestedBy],
      type: "change_order_approved",
      title: `Change Order Approved: ${updated.coNumber}`,
      message: `Change Order #${updated.coNumber} ("${updated.title}") was approved.`,
      link: `/projects/${updated.projectId}/change-orders`,
      preferenceKey: "notifyChangeOrder",
    });
  }

  return { data: updated };
};

export const rejectChangeOrder = async (
  id: string,
  tenantId: string,
  userId: string,
  data: { reason: string },
) => {
  const result = await prisma.changeOrder.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["submitted", "under_review"] },
      deletedAt: null,
    },
    data: {
      status: "rejected",
      rejectionReason: data.reason,
      approvedById: userId,
      rejectedAt: new Date(),
      reviewedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" as const };
  }

  const updated = await prisma.changeOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      requester: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      items: { where: { deletedAt: null } },
    },
  });

  if (updated && updated.requestedBy) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: [updated.requestedBy],
      type: "change_order_rejected",
      title: `Change Order Rejected: ${updated.coNumber}`,
      message: `Change Order #${updated.coNumber} ("${updated.title}") was rejected: ${data.reason}`,
      link: `/projects/${updated.projectId}/change-orders`,
      preferenceKey: "notifyChangeOrder",
    });
  }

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
    where: {
      id,
      tenantId,
      status: { in: ["draft", "submitted"] },
      deletedAt: null,
    },
  });

  if (!co) {
    return { error: "INVALID_STATE" as const };
  }

  if (data.budgetItemId) {
    const isValidBudgetItem = await validateBudgetItemIds(
      tenantId,
      co.projectId,
      [data.budgetItemId],
    );

    if (!isValidBudgetItem) {
      return { error: "INVALID_BUDGET_ITEM" as const };
    }
  }

  const quantity = data.quantity ? Number(data.quantity) : 1;
  const unitCost = Number(data.unitCost);
  const totalCost = quantity * unitCost;

  const item = await runInTransaction(async (tx) => {
    const newItem = await tx.changeOrderItem.create({
      data: {
        changeOrderId: id,
        tenantId,
        category: data.category,
        description: data.description,
        quantity,
        unitCost,
        totalCost,
        budgetItemId: data.budgetItemId,
        notes: data.notes ? String(data.notes) : undefined,
      },
      include: {
        budgetItem: { select: { id: true, category: true, description: true } },
      },
    });

    const allItems = await tx.changeOrderItem.findMany({
      where: { changeOrderId: id, tenantId, deletedAt: null },
    });
    const totalEstimated = allItems.reduce(
      (sum: number, i: { totalCost: unknown }) => sum + Number(i.totalCost),
      0,
    );
    await tx.changeOrder.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { estimatedCost: totalEstimated },
    });

    return newItem;
  });

  return { data: item };
};

export const removeChangeOrderItem = async (
  id: string,
  itemId: string,
  tenantId: string,
) => {
  const co = await prisma.changeOrder.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
      status: { in: ["draft", "submitted"] },
    },
  });

  if (!co) {
    return { error: "INVALID_STATE" as const };
  }

  const result = await runInTransaction(async (tx) => {
    const deleted = await tx.changeOrderItem.updateMany({
      where: { id: itemId, changeOrderId: id, tenantId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    if (deleted.count === 0) {
      return { error: "NOT_FOUND" as const };
    }

    const remaining = await tx.changeOrderItem.findMany({
      where: { changeOrderId: id, tenantId, deletedAt: null },
    });
    const totalEstimated = remaining.reduce(
      (sum, i) => sum + Number(i.totalCost),
      0,
    );
    await tx.changeOrder.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { estimatedCost: totalEstimated },
    });

    return { data: true };
  });

  return result;
};

export const deleteChangeOrder = async (id: string, tenantId: string) => {
  const co = await prisma.changeOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!co) {
    return { error: "INVALID_STATE" as const };
  }

  if (co.status !== "draft") {
    return { error: "INVALID_STATE" as const };
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.changeOrder.updateMany({
      where: { id, tenantId, status: "draft", deletedAt: null },
      data: { deletedAt: now },
    });

    await tx.changeOrderItem.updateMany({
      where: { changeOrderId: id, tenantId, deletedAt: null },
      data: { deletedAt: now },
    });
  });

  return { data: true };
};
