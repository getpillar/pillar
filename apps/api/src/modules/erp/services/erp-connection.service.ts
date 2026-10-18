import { prisma } from "@pillar/database";
import type {
  CreateConnectionDTO,
  UpdateConnectionDTO,
  ErpConnectionsQueryDTO,
  ErpSyncLogsQueryDTO,
  ResolveConflictDTO,
  CreateEntityMappingDTO,
  EntityMappingsQueryDTO,
} from "@/modules/erp/schemas/erp.schema.js";
import { ErpSyncEngine } from "@/modules/erp/domain/sync.engine.js";
import { createErpAdapter } from "@/modules/erp/adapters/adapter-factory.js";
import { logger } from "@/common/logger.js";

const engine = new ErpSyncEngine(prisma);

export const getConnections = async (
  tenantId: string,
  query: Partial<ErpConnectionsQueryDTO> = {},
) => {
  const page = query.page || 1;
  const limit = query.limit || 50;
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
  };
  if (query.provider) where.provider = query.provider;
  if (query.status) where.status = query.status;

  const [connections, total] = await Promise.all([
    prisma.erpConnection.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.erpConnection.count({ where }),
  ]);

  return {
    data: connections,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const createConnection = async (
  tenantId: string,
  userId: string,
  body: CreateConnectionDTO,
) => {
  const existing = await prisma.erpConnection.findFirst({
    where: { tenantId, provider: body.provider, deletedAt: null },
  });

  if (existing) {
    return { error: "ALREADY_CONNECTED" as const };
  }

  const connection = await prisma.erpConnection.create({
    data: {
      tenantId,
      provider: body.provider,
      displayName: body.displayName,
      status: "disconnected",
      credentials: body.credentials,
      refreshToken: body.refreshToken,
      webhookSecret: body.webhookSecret,
      syncConfig: body.syncConfig
        ? JSON.parse(JSON.stringify(body.syncConfig))
        : {},
      connectedBy: userId,
      connectedAt: new Date(),
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "created",
      entityType: "erp_connection",
      entityId: connection.id,
      entityName: `${connection.provider}: ${connection.displayName}`,
    },
  });

  return { data: connection };
};

export const getConnectionById = async (id: string, tenantId: string) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      syncLogs: {
        take: 10,
        orderBy: { startedAt: "desc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: connection };
};

export const updateConnection = async (
  id: string,
  tenantId: string,
  userId: string,
  body: UpdateConnectionDTO,
) => {
  const existing = await prisma.erpConnection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  const updateData: Record<string, unknown> = {};
  if (body.displayName !== undefined) updateData.displayName = body.displayName;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.credentials !== undefined) updateData.credentials = body.credentials;
  if (body.refreshToken !== undefined)
    updateData.refreshToken = body.refreshToken;
  if (body.webhookSecret !== undefined)
    updateData.webhookSecret = body.webhookSecret;
  if (body.syncConfig !== undefined) {
    updateData.syncConfig = JSON.parse(JSON.stringify(body.syncConfig));
  }

  const updated = await prisma.erpConnection.update({
    where: { id },
    data: updateData,
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "updated",
      entityType: "erp_connection",
      entityId: id,
      entityName: `${updated.provider}: ${updated.displayName}`,
      changes: JSON.parse(JSON.stringify(body)),
    },
  });

  return { data: updated };
};

export const deleteConnection = async (
  id: string,
  tenantId: string,
  userId?: string,
) => {
  const existing = await prisma.erpConnection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.erpConnection.update({
    where: { id },
    data: {
      deletedAt: new Date(),
      status: "disconnected",
    },
  });

  if (userId) {
    await prisma.activityLog.create({
      data: {
        tenantId,
        userId,
        action: "deleted",
        entityType: "erp_connection",
        entityId: id,
        entityName: `${existing.provider}: ${existing.displayName}`,
      },
    });
  }

  return { data: true };
};

export const testConnection = async (id: string, tenantId: string) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  try {
    const adapter = createErpAdapter(connection);
    const isConnected = await adapter.testConnection();

    if (isConnected && connection.status === "error") {
      await prisma.erpConnection.update({
        where: { id },
        data: { status: "connected" },
      });
    }

    return {
      data: {
        connected: isConnected,
        provider: connection.provider,
        displayName: connection.displayName,
        testedAt: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    logger.error(
      { err, connectionId: id, tenantId },
      "ERP test connection failed",
    );
    const message =
      err instanceof Error ? err.message : "Failed to connect to ERP provider";

    await prisma.erpConnection.update({
      where: { id },
      data: { status: "error" },
    });

    return {
      error: "CONNECTION_FAILED" as const,
      message,
    };
  }
};

export const syncConnection = async (id: string, tenantId: string) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  try {
    await engine.syncConnection(id, tenantId);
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
  query: Partial<ErpSyncLogsQueryDTO> = {},
) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id: connectionId, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  const page = query.page || 1;
  const limit = query.limit || 25;
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {
    erpConnectionId: connectionId,
    tenantId,
    deletedAt: null,
  };
  if (query.status && query.status !== "all") {
    where.status = query.status;
  }
  if (query.entityType) {
    where.entityType = query.entityType;
  }
  if (query.syncType) {
    where.syncType = query.syncType;
  }
  if (query.direction) {
    where.direction = query.direction;
  }
  if (query.from || query.to) {
    const dateFilter: Record<string, Date> = {};
    if (query.from) dateFilter.gte = new Date(query.from);
    if (query.to) dateFilter.lte = new Date(query.to);
    where.startedAt = dateFilter;
  }

  const [items, total] = await Promise.all([
    prisma.erpSyncLog.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip,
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

export const getSyncLogById = async (logId: string, tenantId: string) => {
  const syncLog = await prisma.erpSyncLog.findFirst({
    where: { id: logId, tenantId, deletedAt: null },
    include: {
      erpConnection: {
        select: { id: true, provider: true, displayName: true, status: true },
      },
    },
  });

  if (!syncLog) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: syncLog };
};

export const retrySyncLog = async (logId: string, tenantId: string) => {
  const syncLog = await prisma.erpSyncLog.findFirst({
    where: { id: logId, tenantId, deletedAt: null },
    include: { erpConnection: true },
  });

  if (!syncLog) {
    return { error: "NOT_FOUND" as const };
  }

  try {
    await engine.syncConnection(syncLog.erpConnectionId, tenantId);
    const updated = await prisma.erpSyncLog.findFirst({
      where: { id: logId, tenantId, deletedAt: null },
    });
    return { data: updated || syncLog };
  } catch (err: unknown) {
    logger.error(err, "ERP sync log retry failed");
    const errorMessage = err instanceof Error ? err.message : "Retry failed";
    return { error: errorMessage };
  }
};

export const resolveSyncConflict = async (
  logId: string,
  tenantId: string,
  userId: string,
  body: ResolveConflictDTO,
) => {
  const syncLog = await prisma.erpSyncLog.findFirst({
    where: { id: logId, tenantId, deletedAt: null },
  });

  if (!syncLog) {
    return { error: "NOT_FOUND" as const };
  }

  if (syncLog.status !== "conflict") {
    return {
      error: "NOT_A_CONFLICT" as const,
      message: "Sync log is not in conflict state",
    };
  }

  const existingDetails =
    typeof syncLog.conflictDetails === "object" &&
    syncLog.conflictDetails !== null
      ? (syncLog.conflictDetails as Record<string, unknown>)
      : {};

  const updated = await prisma.erpSyncLog.update({
    where: { id: logId },
    data: {
      status: "success",
      resolvedAt: new Date(),
      resolvedBy: userId,
      conflictDetails: {
        ...existingDetails,
        resolutionAction: body.resolutionAction,
        resolutionNotes: body.resolutionNotes,
        resolvedByUserId: userId,
      },
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "resolved_conflict",
      entityType: "erp_sync_log",
      entityId: logId,
      entityName: `Sync Log Conflict: ${syncLog.entityType || logId}`,
      changes: JSON.parse(JSON.stringify(body)),
    },
  });

  return { data: updated };
};

export const getEntityMappings = async (
  connectionId: string,
  tenantId: string,
  query: Partial<EntityMappingsQueryDTO> = {},
) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id: connectionId, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  const page = query.page || 1;
  const limit = query.limit || 50;
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {
    erpConnectionId: connectionId,
    tenantId,
    deletedAt: null,
  };
  if (query.entityType) {
    where.entityType = query.entityType;
  }
  if (query.search) {
    where.OR = [
      { internalId: { contains: query.search, mode: "insensitive" } },
      { externalId: { contains: query.search, mode: "insensitive" } },
      { externalRef: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.erpEntityMapping.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.erpEntityMapping.count({ where }),
  ]);

  return {
    data: items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const createEntityMapping = async (
  connectionId: string,
  tenantId: string,
  userId: string,
  body: CreateEntityMappingDTO,
) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id: connectionId, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  const existing = await prisma.erpEntityMapping.findFirst({
    where: {
      erpConnectionId: connectionId,
      tenantId,
      entityType: body.entityType,
      deletedAt: null,
      OR: [{ internalId: body.internalId }, { externalId: body.externalId }],
    },
  });

  if (existing) {
    return {
      error: "DUPLICATE_MAPPING" as const,
      message:
        "An entity mapping for this internal or external ID already exists",
    };
  }

  const mapping = await prisma.erpEntityMapping.create({
    data: {
      tenantId,
      erpConnectionId: connectionId,
      entityType: body.entityType,
      internalId: body.internalId,
      externalId: body.externalId,
      externalRef: body.externalRef,
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "created",
      entityType: "erp_entity_mapping",
      entityId: mapping.id,
      entityName: `${body.entityType}: ${body.internalId} -> ${body.externalId}`,
    },
  });

  return { data: mapping };
};

export const deleteEntityMapping = async (
  mappingId: string,
  tenantId: string,
  userId?: string,
) => {
  const existing = await prisma.erpEntityMapping.findFirst({
    where: { id: mappingId, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.erpEntityMapping.update({
    where: { id: mappingId },
    data: { deletedAt: new Date() },
  });

  if (userId) {
    await prisma.activityLog.create({
      data: {
        tenantId,
        userId,
        action: "deleted",
        entityType: "erp_entity_mapping",
        entityId: mappingId,
        entityName: `${existing.entityType}: ${existing.internalId}`,
      },
    });
  }

  return { data: true };
};
