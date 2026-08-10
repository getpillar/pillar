import { prisma } from "@pillar/database";
import type { CreateConnectionDTO } from "@/modules/erp/schemas/erp.schema.js";
import { ErpSyncEngine } from "@/modules/erp/domain/sync.engine.js";
import { logger } from "@/common/logger.js";

const engine = new ErpSyncEngine(prisma);

export const getConnections = async (tenantId: string) => {
  const connections = await prisma.erpConnection.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return { data: connections };
};

export const createConnection = async (
  tenantId: string,
  userId: string,
  body: CreateConnectionDTO,
) => {
  const existing = await prisma.erpConnection.findFirst({
    where: { tenantId, provider: body.provider },
  });

  if (existing) {
    return { error: "ALREADY_CONNECTED" };
  }

  const connection = await prisma.erpConnection.create({
    data: {
      tenantId,
      provider: body.provider,
      displayName: body.displayName,
      status: "disconnected",
      connectedBy: userId,
    },
  });

  return { data: connection };
};

export const getConnectionById = async (id: string, tenantId: string) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id, tenantId },
    include: {
      syncLogs: {
        take: 10,
        orderBy: { startedAt: "desc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!connection) {
    return { error: "NOT_FOUND" };
  }

  return { data: connection };
};

export const deleteConnection = async (id: string, tenantId: string) => {
  const result = await prisma.erpConnection.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const syncConnection = async (id: string, tenantId: string) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id, tenantId },
  });

  if (!connection) {
    return { error: "NOT_FOUND" };
  }

  try {
    await engine.syncConnection(id);
    return { data: true };
  } catch (err: unknown) {
    logger.error(err, "ERP connection sync failed");
    const msg = err instanceof Error ? err.message : "Sync failed";
    return { error: msg };
  }
};

export const getSyncLogs = async (
  connectionId: string,
  tenantId: string,
  query: { status?: string; page: number; limit: number },
) => {
  const { status, page, limit } = query;

  const connection = await prisma.erpConnection.findFirst({
    where: { id: connectionId, tenantId },
  });

  if (!connection) {
    return { error: "NOT_FOUND" };
  }

  const where: Record<string, unknown> = {
    erpConnectionId: connectionId,
    tenantId,
    deletedAt: null,
  };
  if (status && status !== "all") {
    where.status = status;
  }

  const [items, total] = await Promise.all([
    prisma.erpSyncLog.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.erpSyncLog.count({ where }),
  ]);

  return {
    data: {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const retrySyncLog = async (logId: string, tenantId: string) => {
  const syncLog = await prisma.erpSyncLog.findFirst({
    where: { id: logId, tenantId },
    include: { erpConnection: true },
  });

  if (!syncLog) {
    return { error: "NOT_FOUND" };
  }

  try {
    await engine.syncConnection(syncLog.erpConnectionId);
    const updated = await prisma.erpSyncLog.findFirst({
      where: { id: logId, tenantId },
    });
    return { data: updated || syncLog };
  } catch (err: unknown) {
    logger.error(err, "ERP sync log retry failed");
    const errorMessage = err instanceof Error ? err.message : "Retry failed";
    return { error: errorMessage };
  }
};
