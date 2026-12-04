import crypto from "node:crypto";
import * as pillarConfig from "@pillar/config";
import { prisma, tenantContext, withSystemRlsBypass } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import type { FastifyBaseLogger } from "fastify";
import { redis } from "@/common/redis.js";
import { systemQueue } from "@/common/queues.js";

const ALLOWED_PROVIDERS = new Set([
  "quickbooks_online",
  "quickbooks",
  "sage_300",
  "sage",
  "procore",
  "xero",
  "custom",
]);

const MAX_TIMESTAMP_DRIFT_MS = 5 * 60 * 1000; // 5 minutes tolerance

function getGlobalErpWebhookSecret(): string | undefined {
  const exportedKeys = new Set(Object.keys(pillarConfig));
  const cfg = pillarConfig as {
    securityConfig?: { erpWebhookSecret?: string };
  };
  return exportedKeys.has("securityConfig")
    ? cfg.securityConfig?.erpWebhookSecret
    : undefined;
}

function isProductionOrStaging(): boolean {
  const exportedKeys = new Set(Object.keys(pillarConfig));
  const cfg = pillarConfig as {
    serverConfig?: { isProd?: boolean; isStaging?: boolean; nodeEnv?: string };
  };
  if (exportedKeys.has("serverConfig") && cfg.serverConfig) {
    return Boolean(
      cfg.serverConfig.isProd ||
      cfg.serverConfig.isStaging ||
      cfg.serverConfig.nodeEnv === "production" ||
      cfg.serverConfig.nodeEnv === "staging",
    );
  }
  return (
    process.env.NODE_ENV === "production" || process.env.NODE_ENV === "staging"
  );
}

function mapWebhookProviderToConnectionProvider(
  normalizedProvider: string,
): string {
  if (normalizedProvider.includes("quickbooks")) return "quickbooks_online";
  if (normalizedProvider.includes("sage")) return "sage_300";
  return normalizedProvider;
}

export interface ProcessWebhookParams {
  provider: string;
  signature?: string | string[];
  timestamp?: string | string[];
  deliveryId?: string | string[];
  tenantId?: string;
  connectionId?: string;
  body: unknown;
  rawBody?: string | Buffer;
  logger: FastifyBaseLogger;
}

function normalizeSignature(sig: string): string {
  let cleaned = sig.trim();
  if (cleaned.startsWith("sha256=")) {
    cleaned = cleaned.slice(7);
  }
  return cleaned;
}

function verifySignature(
  rawBody: string | Buffer,
  secret: string,
  providedSignature: string,
): boolean {
  const normalizedProvided = normalizeSignature(providedSignature);
  const providedBuffer = Buffer.from(normalizedProvided, "utf8");

  // 1. Compute Hex digest
  const computedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  const hexBuffer = Buffer.from(computedHex, "utf8");

  if (
    providedBuffer.length === hexBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, hexBuffer)
  ) {
    return true;
  }

  // 2. Compute Base64 digest (QuickBooks, Xero, etc.)
  const computedBase64 = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");
  const base64Buffer = Buffer.from(computedBase64, "utf8");

  if (
    providedBuffer.length === base64Buffer.length &&
    crypto.timingSafeEqual(providedBuffer, base64Buffer)
  ) {
    return true;
  }

  return false;
}

function extractEntityInfo(
  _provider: string,
  body: unknown,
): { entityType: string; count: number; externalId?: string } {
  if (!body || typeof body !== "object") {
    return { entityType: "event", count: 1 };
  }

  const payload = body as Record<string, unknown>;

  // QuickBooks Online webhook format: { eventNotifications: [{ dataChangeEvent: { entities: [...] } }] }
  if (
    Array.isArray(payload.eventNotifications) &&
    payload.eventNotifications.length > 0
  ) {
    const firstNotification = payload.eventNotifications[0] as Record<
      string,
      unknown
    >;
    const dataChangeEvent = firstNotification?.dataChangeEvent as
      | Record<string, unknown>
      | undefined;
    const entities = (dataChangeEvent?.entities as unknown[]) || [];
    const firstEntity = entities[0] as
      | { name?: string; id?: string }
      | undefined;
    return {
      entityType: firstEntity?.name?.toLowerCase() || "quickbooks_event",
      count: entities.length || 1,
      externalId: firstEntity?.id,
    };
  }

  // Procore format: { resource_name: "Invoices", event_type: "create", id: 1234 }
  if (typeof payload.resource_name === "string") {
    return {
      entityType: payload.resource_name.toLowerCase(),
      count: 1,
      externalId: payload.id ? String(payload.id) : undefined,
    };
  }

  // Generic payload: { event: "...", data: [...] }
  if (Array.isArray(payload.data)) {
    return {
      entityType: (payload.event as string) || "batch_event",
      count: payload.data.length,
    };
  }

  return {
    entityType: (payload.event as string) || "event",
    count: 1,
    externalId: payload.id ? String(payload.id) : undefined,
  };
}

export const processWebhook = async (params: ProcessWebhookParams) => {
  const {
    provider,
    signature,
    timestamp,
    deliveryId,
    tenantId,
    connectionId,
    body,
    rawBody,
    logger,
  } = params;

  // 1. Validate provider
  const normalizedProvider = provider.toLowerCase().trim();
  if (!ALLOWED_PROVIDERS.has(normalizedProvider)) {
    logger.warn({ provider }, "Unsupported ERP provider for webhook.");
    throw new Error("INVALID_PROVIDER");
  }

  // 2. Validate signature presence
  const rawSignature = Array.isArray(signature) ? signature[0] : signature;
  if (!rawSignature || typeof rawSignature !== "string") {
    logger.warn(
      { provider: normalizedProvider },
      "Webhook received without signature.",
    );
    throw new Error("UNAUTHORIZED");
  }

  // 3. Mandatory timestamp replay guard (must be present, parseable, and within 5-minute window)
  const rawTimestamp = Array.isArray(timestamp) ? timestamp[0] : timestamp;
  if (
    !rawTimestamp ||
    typeof rawTimestamp !== "string" ||
    rawTimestamp.trim() === ""
  ) {
    logger.warn(
      { provider: normalizedProvider },
      "Webhook received without required timestamp header.",
    );
    throw new Error("UNAUTHORIZED");
  }

  const trimmedTimestamp = rawTimestamp.trim();
  const numericTimestamp = Number(trimmedTimestamp);
  const parsedTime = !Number.isNaN(numericTimestamp)
    ? numericTimestamp * (numericTimestamp < 1e11 ? 1000 : 1)
    : new Date(trimmedTimestamp).getTime();

  if (!Number.isFinite(parsedTime) || parsedTime <= 0) {
    logger.warn(
      { provider: normalizedProvider, timestamp: rawTimestamp },
      "Webhook received with invalid timestamp format.",
    );
    throw new Error("UNAUTHORIZED");
  }

  if (Math.abs(Date.now() - parsedTime) > MAX_TIMESTAMP_DRIFT_MS) {
    logger.warn(
      { provider: normalizedProvider, timestamp: rawTimestamp },
      "Webhook timestamp expired (replay attack guard).",
    );
    throw new Error("REPLAY_ATTACK");
  }

  // 4. Validate rawBody
  if (!rawBody) {
    logger.error(
      "No rawBody found on webhook request. Cannot verify signature.",
    );
    throw new Error("UNAUTHORIZED");
  }

  // 5. Resolve connection & secret with strict (connectionId, tenantId, provider) binding.
  // Production/staging require a tenant-bound connection and per-connection webhookSecret (no global fallback).
  const expectedProvider =
    mapWebhookProviderToConnectionProvider(normalizedProvider);
  const prodOrStaging = isProductionOrStaging();
  let resolvedSecret: string | undefined;
  let connection: { id: string; tenantId: string } | null = null;

  if (connectionId || tenantId) {
    const dbConn = await withSystemRlsBypass(() =>
      prisma.erpConnection.findFirst({
        where: {
          ...(connectionId ? { id: connectionId } : {}),
          ...(tenantId ? { tenantId } : {}),
          provider: expectedProvider,
          deletedAt: null,
        },
        select: { id: true, tenantId: true, webhookSecret: true },
      }),
    );

    if (
      !dbConn ||
      (tenantId && dbConn.tenantId !== tenantId) ||
      (connectionId && dbConn.id !== connectionId)
    ) {
      logger.warn(
        {
          provider: normalizedProvider,
          connectionId,
          tenantId,
        },
        "Webhook connection/tenant binding mismatch or connection not found.",
      );
      throw new Error("UNAUTHORIZED");
    }

    connection = { id: dbConn.id, tenantId: dbConn.tenantId };
    if (dbConn.webhookSecret) {
      resolvedSecret = dbConn.webhookSecret;
    } else if (!prodOrStaging) {
      resolvedSecret = getGlobalErpWebhookSecret();
    }
  } else if (!prodOrStaging) {
    resolvedSecret = getGlobalErpWebhookSecret();
  }

  if (!resolvedSecret) {
    logger.error(
      {
        provider: normalizedProvider,
        connectionId,
        tenantId,
        prodOrStaging,
      },
      "ERP webhook secret is not configured for connection/environment.",
    );
    throw new Error("UNAUTHORIZED");
  }

  // 6. Verify signature BEFORE writing Redis deduplication keys (prevents unauthenticated dedup poisoning)
  const isValid = verifySignature(rawBody, resolvedSecret, rawSignature);
  if (!isValid) {
    logger.warn(
      { provider: normalizedProvider, connectionId: connection?.id },
      "Invalid webhook signature received.",
    );
    throw new Error("UNAUTHORIZED");
  }

  // 7. Track authenticated delivery IDs or signature digest in Redis (24h TTL)
  const rawDeliveryId = Array.isArray(deliveryId) ? deliveryId[0] : deliveryId;
  const dedupId =
    rawDeliveryId ||
    crypto.createHash("sha256").update(rawSignature).digest("hex");
  const dedupScope = connection
    ? `${normalizedProvider}:${connection.id}`
    : normalizedProvider;
  const dedupKey = `webhook:dedup:${dedupScope}:${dedupId}`;

  const acquired = await redis.set(dedupKey, "1", "EX", 86400, "NX");
  if (acquired !== "OK") {
    logger.warn(
      {
        provider: normalizedProvider,
        dedupId,
        connectionId: connection?.id,
      },
      "Duplicate webhook delivery detected (replay attack guard).",
    );
    throw new Error("REPLAY_ATTACK");
  }

  // 7. Extract event metadata and persist audit log if connection is resolved
  const { entityType, count, externalId } = extractEntityInfo(
    normalizedProvider,
    body,
  );

  if (connection) {
    try {
      await tenantContext.run({ tenantId: connection.tenantId }, async () => {
        await prisma.erpSyncLog.create({
          data: {
            tenantId: connection.tenantId,
            erpConnectionId: connection.id,
            syncType: "webhook",
            direction: "pull",
            entityType: entityType.slice(0, 50),
            externalId: externalId ? externalId.slice(0, 255) : null,
            status: "success",
            requestPayload: (body ?? {}) as Prisma.InputJsonValue,
            startedAt: new Date(),
            completedAt: new Date(),
          },
        });

        await prisma.erpConnection.update({
          where: { id: connection.id },
          data: {
            lastSyncAt: new Date(),
            lastSyncStatus: "success",
            lastSyncItemCount: count,
          },
        });
      });
    } catch (logErr) {
      logger.error(logErr, "Failed to persist ERP webhook sync log.");
    }
  }

  // 8. Dispatch background processing jobs onto BullMQ for invoice and payment reconciliation
  if (connection || tenantId) {
    const jobTenantId = connection ? connection.tenantId : tenantId!;
    try {
      await systemQueue.add("reconcile-erp-webhook", {
        tenantId: jobTenantId,
        erpConnectionId: connection?.id,
        provider: normalizedProvider,
        entityType,
        externalId: externalId ?? null,
        eventCount: count,
        payload: body,
      });
      logger.info(
        {
          provider: normalizedProvider,
          entityType,
          connectionId: connection?.id,
          tenantId: jobTenantId,
        },
        "Dispatched ERP webhook reconciliation job onto BullMQ systemQueue.",
      );
    } catch (queueErr) {
      logger.error(
        queueErr,
        "Failed to dispatch ERP webhook reconciliation job onto BullMQ.",
      );
    }
  }

  logger.info(
    {
      provider: normalizedProvider,
      entityType,
      eventCount: count,
      connectionId: connection?.id,
    },
    "Successfully verified and processed ERP webhook.",
  );

  return {
    data: {
      received: true,
      provider: normalizedProvider,
      eventCount: count,
    },
  };
};
