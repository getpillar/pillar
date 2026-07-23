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
