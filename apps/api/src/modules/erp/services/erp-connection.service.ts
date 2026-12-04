import { prisma } from "@pillar/database";
import { ERP_PROVIDERS_METADATA } from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";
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
import {
  createErpAdapter,
  UnsupportedErpProviderError,
} from "@/modules/erp/adapters/adapter-factory.js";
import {
  assertSafeErpOutboundUrl,
  SsrfValidationError,
} from "@/common/utils/ssrf.util.js";
import { logger } from "@/common/logger.js";

const VALID_REALM_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

async function validateErpCredentialsInput(
  provider: string,
  rawCredentials?: string,
): Promise<{ valid: true } | { valid: false; message: string }> {
  if (!rawCredentials) {
    return { valid: true };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawCredentials);
  } catch {
    // Non-JSON opaque/encrypted token string — no baseUrl field to validate
    return { valid: true };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { valid: true };
  }

  const record = parsed as Record<string, unknown>;
  if (
    record.baseUrl !== undefined &&
    record.baseUrl !== null &&
    record.baseUrl !== ""
  ) {
    if (typeof record.baseUrl !== "string") {
      return {
        valid: false,
        message: "ERP credentials baseUrl must be a string",
      };
    }
    try {
      await assertSafeErpOutboundUrl(record.baseUrl, {
        provider,
        purpose: "api",
      });
    } catch (err) {
      if (err instanceof SsrfValidationError) {
        return { valid: false, message: err.message };
      }
      throw err;
    }
  }

  if (
    record.realmId !== undefined &&
    record.realmId !== null &&
    record.realmId !== ""
  ) {
    if (
      typeof record.realmId !== "string" ||
      !VALID_REALM_ID_REGEX.test(record.realmId)
    ) {
      return { valid: false, message: "Invalid QuickBooks realmId format" };
    }
  }

  return { valid: true };
}

const engine = new ErpSyncEngine(prisma);

export function sanitizeErpConnection<T extends Record<string, unknown>>(
  connection: T,
): Omit<T, "credentials" | "refreshToken" | "webhookSecret"> & {
  hasCredentials?: boolean;
  hasRefreshToken?: boolean;
  hasWebhookSecret?: boolean;
} {
  const { credentials, refreshToken, webhookSecret, ...rest } = connection;
  return {
    ...rest,
    hasCredentials: Boolean(credentials),
    hasRefreshToken: Boolean(refreshToken),
    hasWebhookSecret: Boolean(webhookSecret),
  };
}

export const invalidateErpCaches = async (
  tenantId: string,
  connectionId?: string,
) => {
  if (connectionId) {
    await cacheService.del(`erp-connection:${tenantId}:${connectionId}`);
  }
  await Promise.all([
    cacheService.invalidateByTenantAndPattern(tenantId, "erp-connections:*"),
    cacheService.invalidateByTenantAndPattern(tenantId, "erp-connection:*"),
    cacheService.invalidateByTenantAndPattern(tenantId, "erp-mappings:*"),
  ]);
};

export const getConnections = async (
  tenantId: string,
  query: Partial<ErpConnectionsQueryDTO> = {},
) => {
  const cacheKey = cacheService.generateListCacheKey(
    "erp-connections",
    tenantId,
    query as Record<string, unknown>,
  );

  const cached = await cacheService.get<{
    data: unknown[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }>(cacheKey);

  if (cached) {
    return cached;
  }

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

  const sanitized = connections.map((conn) => sanitizeErpConnection(conn));

  const result = {
    data: sanitized,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };

  await cacheService.set(cacheKey, result, 300);

  return result;
};

export const getSupportedProviders = () => {
  return ERP_PROVIDERS_METADATA;
};

export const createConnection = async (
  tenantId: string,
  userId: string,
  body: CreateConnectionDTO,
) => {
  if (body.provider !== "quickbooks_online") {
    return {
      error: "PROVIDER_NOT_SUPPORTED" as const,
      message: `ERP provider '${body.provider}' is not fully implemented yet. Currently supported providers: QuickBooks Online.`,
    };
  }

  const credCheck = await validateErpCredentialsInput(
    body.provider,
    body.credentials,
  );
  if (!credCheck.valid) {
    return {
      error: "INVALID_CREDENTIALS" as const,
      message: credCheck.message,
    };
  }

  const existing = await prisma.erpConnection.findFirst({
    where: { tenantId, provider: body.provider },
  });

  if (existing && existing.deletedAt === null) {
    return { error: "ALREADY_CONNECTED" as const };
  }

  if (existing && existing.deletedAt !== null) {
    const reactivated = await prisma.erpConnection.update({
      where: { id: existing.id },
      data: {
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
        deletedAt: null,
      },
    });

    await prisma.activityLog.create({
      data: {
        tenantId,
        userId,
        action: "created",
        entityType: "erp_connection",
        entityId: reactivated.id,
        entityName: `${reactivated.provider}: ${reactivated.displayName}`,
      },
    });

    await invalidateErpCaches(tenantId, reactivated.id);

    return { data: sanitizeErpConnection(reactivated) };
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

  await invalidateErpCaches(tenantId, connection.id);

  return { data: sanitizeErpConnection(connection) };
};

export const getConnectionById = async (id: string, tenantId: string) => {
  const cacheKey = `erp-connection:${tenantId}:${id}`;
  const cached = await cacheService.get<Record<string, unknown>>(cacheKey);
  if (cached) {
    return { data: cached };
  }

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

  const sanitized = sanitizeErpConnection(connection);

  await cacheService.set(cacheKey, sanitized, 300);

  return { data: sanitized };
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

  if (body.credentials !== undefined) {
    const credCheck = await validateErpCredentialsInput(
      existing.provider,
      body.credentials,
    );
    if (!credCheck.valid) {
      return {
        error: "INVALID_CREDENTIALS" as const,
        message: credCheck.message,
      };
    }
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
    where: { id, tenantId },
    data: updateData,
  });

  const sanitizedChanges: Record<string, unknown> = { ...body };
  if (sanitizedChanges.credentials !== undefined)
    sanitizedChanges.credentials = "[REDACTED]";
  if (sanitizedChanges.refreshToken !== undefined)
    sanitizedChanges.refreshToken = "[REDACTED]";
  if (sanitizedChanges.webhookSecret !== undefined)
    sanitizedChanges.webhookSecret = "[REDACTED]";

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "updated",
      entityType: "erp_connection",
      entityId: id,
      entityName: `${updated.provider}: ${updated.displayName}`,
      changes: JSON.parse(JSON.stringify(sanitizedChanges)),
    },
  });

  await invalidateErpCaches(tenantId, id);

  return { data: sanitizeErpConnection(updated) };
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

  const now = new Date();
  await prisma.$transaction([
    prisma.erpConnection.update({
      where: { id },
      data: {
        deletedAt: now,
        status: "disconnected",
      },
    }),
    prisma.erpEntityMapping.updateMany({
      where: { erpConnectionId: id, tenantId, deletedAt: null },
      data: { deletedAt: now },
    }),
  ]);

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

  await invalidateErpCaches(tenantId, id);

  return { data: true };
};

export const testConnection = async (
  id: string,
  tenantId: string,
  userId?: string,
) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  if (connection.provider !== "quickbooks_online") {
    return {
      error: "PROVIDER_NOT_SUPPORTED" as const,
      message: `ERP provider '${connection.provider}' is not fully implemented yet. Currently supported providers: QuickBooks Online.`,
    };
  }

  try {
    const adapter = createErpAdapter(connection);
    const isConnected = await adapter.testConnection();

    if (isConnected && connection.status === "error") {
      await prisma.erpConnection.update({
        where: { id },
        data: { status: "connected" },
      });
      await invalidateErpCaches(tenantId, id);
    }

    if (userId) {
      await prisma.activityLog.create({
        data: {
          tenantId,
          userId,
          action: "tested_connection",
          entityType: "erp_connection",
          entityId: id,
          entityName: `${connection.provider}: ${connection.displayName}`,
          metadata: { status: isConnected ? "connected" : "disconnected" },
        },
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
    if (err instanceof UnsupportedErpProviderError) {
      return {
        error: "PROVIDER_NOT_SUPPORTED" as const,
        message: err.message,
      };
    }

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
    await invalidateErpCaches(tenantId, id);

    if (userId) {
      await prisma.activityLog.create({
        data: {
          tenantId,
          userId,
          action: "tested_connection",
          entityType: "erp_connection",
          entityId: id,
          entityName: `${connection.provider}: ${connection.displayName}`,
          metadata: { status: "error", error: message },
        },
      });
    }

    return {
      error: "CONNECTION_FAILED" as const,
      message,
    };
  }
};

export const syncConnection = async (
  id: string,
  tenantId: string,
  userId?: string,
) => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" as const };
  }

  if (connection.provider !== "quickbooks_online") {
    return {
      error: "PROVIDER_NOT_SUPPORTED" as const,
      message: `ERP provider '${connection.provider}' is not fully implemented yet. Currently supported providers: QuickBooks Online.`,
    };
  }

  try {
    await engine.syncConnection(id, tenantId);
    await invalidateErpCaches(tenantId, id);

    if (userId) {
      await prisma.activityLog.create({
        data: {
          tenantId,
          userId,
          action: "triggered_sync",
          entityType: "erp_connection",
          entityId: id,
          entityName: `${connection.provider}: ${connection.displayName}`,
        },
      });
    }

    return { data: true };
  } catch (err: unknown) {
    if (err instanceof UnsupportedErpProviderError) {
      return {
        error: "PROVIDER_NOT_SUPPORTED" as const,
        message: err.message,
      };
    }

    logger.error(err, "ERP connection sync failed");
    await invalidateErpCaches(tenantId, id);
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

export const retrySyncLog = async (
  logId: string,
  tenantId: string,
  userId?: string,
) => {
  const syncLog = await prisma.erpSyncLog.findFirst({
    where: { id: logId, tenantId, deletedAt: null },
    include: { erpConnection: true },
  });

  if (!syncLog) {
    return { error: "NOT_FOUND" as const };
  }

  try {
    await engine.syncConnection(syncLog.erpConnectionId, tenantId);
    await invalidateErpCaches(tenantId, syncLog.erpConnectionId);

    if (userId) {
      await prisma.activityLog.create({
        data: {
          tenantId,
          userId,
          action: "retried",
          entityType: "erp_sync_log",
          entityId: logId,
          entityName: `Sync Log Retry: ${syncLog.entityType || logId}`,
        },
      });
    }

    const updated = await prisma.erpSyncLog.findFirst({
      where: { id: logId, tenantId, deletedAt: null },
    });
    return { data: updated || syncLog };
  } catch (err: unknown) {
    logger.error(err, "ERP sync log retry failed");
    await invalidateErpCaches(tenantId, syncLog.erpConnectionId);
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

  await invalidateErpCaches(tenantId, syncLog.erpConnectionId);

  return { data: updated };
};

export type GetEntityMappingsResult =
  | {
      error: "NOT_FOUND";
      data?: never;
      pagination?: never;
    }
  | {
      error?: never;
      data: unknown[];
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    };

export const getEntityMappings = async (
  connectionId: string,
  tenantId: string,
  query: Partial<EntityMappingsQueryDTO> = {},
): Promise<GetEntityMappingsResult> => {
  const connection = await prisma.erpConnection.findFirst({
    where: { id: connectionId, tenantId, deletedAt: null },
  });

  if (!connection) {
    return { error: "NOT_FOUND" };
  }

  const cacheKey = cacheService.generateListCacheKey("erp-mappings", tenantId, {
    connectionId,
    ...query,
  } as Record<string, unknown>);

  const cached = await cacheService.get<{
    data: unknown[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }>(cacheKey);

  if (cached) {
    return cached;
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

  const result = {
    data: items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };

  await cacheService.set(cacheKey, result, 300);

  return result;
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

  await invalidateErpCaches(tenantId, connectionId);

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

  await invalidateErpCaches(tenantId, existing.erpConnectionId);

  return { data: true };
};
