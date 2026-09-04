import { runInTransaction, prisma } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { logger } from "@/common/logger.js";

export const getToolCribItems = async (projectId: string, tenantId: string) => {
  const items = await prisma.toolCribItem.findMany({
    where: { projectId, tenantId, isActive: true, deletedAt: null },
    include: {
      creator: { select: { id: true, name: true } },
      checkouts: {
        where: { returnedAt: null, deletedAt: null },
        include: {
          checkedOutBy: { select: { id: true, name: true } },
        },
        orderBy: { checkedOutAt: "desc" },
      },
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 50,
  });

  return { data: items };
};

export const getToolCribItemById = async (id: string, tenantId: string) => {
  const item = await prisma.toolCribItem.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      creator: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      checkouts: {
        include: {
          checkedOutBy: { select: { id: true, name: true } },
          returnedBy: { select: { id: true, name: true } },
        },
        orderBy: { checkedOutAt: "desc" },
        take: 50,
        where: { deletedAt: null },
      },
    },
  });

  if (!item) {
    return { error: "NOT_FOUND" };
  }

  return { data: item };
};

export const createToolCribItem = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  name: string;
  category: string;
  description?: string;
  serialNumber?: string;
  quantity: number;
  condition: string;
  storageLocation?: string;
  notes?: string;
}) => {
  const { tenantId, userId, projectId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const item = await runInTransaction(async (tx) => {
    const itemNumber = await generateSequence(
      tx,
      projectId,
      "TOOL_CRIB",
      "TC",
      3,
    );

    return tx.toolCribItem.create({
      data: {
        tenantId,
        projectId,
        itemNumber,
        ...body,
        availableQty: body.quantity,
        createdBy: userId,
      },
      include: {
        creator: { select: { id: true, name: true } },
      },
    });
  });

  return { data: item };
};

export const updateToolCribItem = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };

  if (data.quantity !== undefined) {
    const newQty = Number(data.quantity);
    const existing = await prisma.toolCribItem.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      return { error: "NOT_FOUND" };
    }

    const checkedOut =
      Number(existing.quantity) - Number(existing.availableQty);
    if (newQty < checkedOut) {
      return { error: "INVALID_QUANTITY", checkedOut };
    }
    updateData.availableQty = newQty - checkedOut;
    updateData.quantity = newQty;
  }

  const result = await prisma.toolCribItem.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.toolCribItem.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteToolCribItem = async (id: string, tenantId: string) => {
  const activeCheckouts = await prisma.toolCheckout.count({
    where: { toolCribItemId: id, returnedAt: null },
  });

  if (activeCheckouts > 0) {
    return { error: "ACTIVE_CHECKOUTS", count: activeCheckouts };
  }

  const result = await prisma.toolCribItem.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const checkoutToolCribItem = async (
  id: string,
  tenantId: string,
  userId: string,
  data: {
    quantity: number;
    expectedReturnAt?: string;
    conditionOut: string;
    notesOut?: string;
  },
) => {
  try {
    const checkout = await runInTransaction(async (tx) => {
      const item = await tx.toolCribItem.findFirst({
        where: { id, tenantId, isActive: true, deletedAt: null },
      });

      if (!item) {
        throw Object.assign(new Error("Tool crib item not found"), {
          code: "NOT_FOUND",
        });
      }

      if (item.availableQty < data.quantity) {
        throw Object.assign(new Error("Insufficient quantity"), {
          code: "INSUFFICIENT_QUANTITY",
          availableQty: item.availableQty,
        });
      }

      await tx.toolCribItem.update({
        where: { id },
        data: { availableQty: { decrement: data.quantity } },
      });

      return tx.toolCheckout.create({
        data: {
          tenantId,
          toolCribItemId: id,
          quantity: data.quantity,
          checkedOutById: userId,
          expectedReturnAt: data.expectedReturnAt
            ? new Date(data.expectedReturnAt)
            : null,
          conditionOut: data.conditionOut,
          notesOut: data.notesOut,
        },
        include: {
          checkedOutBy: { select: { id: true, name: true } },
          toolCribItem: {
            select: { id: true, name: true, itemNumber: true },
          },
        },
      });
    });

    return { data: checkout };
  } catch (err: unknown) {
    const error = err as Error & { code?: string; availableQty?: number };
    if (error.code === "NOT_FOUND") {
      logger.warn(
        { toolCribItemId: id, tenantId },
        "Tool crib item not found for checkout",
      );
      return { error: "NOT_FOUND" };
    }
    if (error.code === "INSUFFICIENT_QUANTITY") {
      logger.warn(
        { toolCribItemId: id, tenantId, quantity: data.quantity },
        "Insufficient quantity for checkout",
      );
      return {
        error: "INSUFFICIENT_QUANTITY",
        availableQty: error.availableQty,
      };
    }
    logger.error(err, "Error checking out tool crib item");
    throw err;
  }
};

export const returnToolCribItem = async (
  id: string,
  tenantId: string,
  userId: string,
  data: {
    checkoutId: string;
    conditionIn: string;
    notesIn?: string;
  },
) => {
  try {
    const result = await runInTransaction(async (tx) => {
      const checkout = await tx.toolCheckout.findFirst({
        where: {
          id: data.checkoutId,
          toolCribItemId: id,
          tenantId,
          returnedAt: null,
          deletedAt: null,
        },
      });

      if (!checkout) {
        throw Object.assign(
          new Error("Checkout not found or already returned"),
          { code: "NOT_FOUND" },
        );
      }

      await tx.toolCribItem.update({
        where: { id },
        data: {
          availableQty: { increment: checkout.quantity },
          condition: data.conditionIn,
        },
      });

      return tx.toolCheckout.update({
        where: { id: data.checkoutId },
        data: {
          returnedAt: new Date(),
          returnedById: userId,
          conditionIn: data.conditionIn,
          notesIn: data.notesIn,
        },
        include: {
          checkedOutBy: { select: { id: true, name: true } },
          returnedBy: { select: { id: true, name: true } },
          toolCribItem: {
            select: { id: true, name: true, itemNumber: true },
          },
        },
      });
    });

    return { data: result };
  } catch (err: unknown) {
    const error = err as Error & { code?: string };
    if (error.code === "NOT_FOUND") {
      logger.warn(
        { toolCribItemId: id, checkoutId: data.checkoutId, tenantId },
        "Checkout not found or already returned",
      );
      return { error: "NOT_FOUND" };
    }
    logger.error(err, "Error returning tool crib item");
    throw err;
  }
};

export const getToolCribItemHistory = async (id: string, tenantId: string) => {
  const item = await prisma.toolCribItem.findFirst({
    where: { id, tenantId },
    select: { id: true },
  });

  if (!item) {
    return { error: "NOT_FOUND" };
  }

  const history = await prisma.toolCheckout.findMany({
    where: { toolCribItemId: id, tenantId },
    include: {
      checkedOutBy: { select: { id: true, name: true } },
      returnedBy: { select: { id: true, name: true } },
    },
    orderBy: { checkedOutAt: "desc" },
    take: 100,
  });

  return { data: history };
};
