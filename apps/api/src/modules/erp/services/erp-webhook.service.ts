import crypto from "node:crypto";
import { securityConfig } from "@pillar/config";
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

  // 3. Replay attack validation & deduplication
  if (timestamp) {
    const rawTimestamp = Array.isArray(timestamp) ? timestamp[0] : timestamp;
    if (rawTimestamp) {
      const parsedTime = Number.isNaN(Number(rawTimestamp))
        ? new Date(rawTimestamp).getTime()
        : Number(rawTimestamp) * (Number(rawTimestamp) < 1e11 ? 1000 : 1);

      if (
        !Number.isNaN(parsedTime) &&
        Math.abs(Date.now() - parsedTime) > MAX_TIMESTAMP_DRIFT_MS
      ) {
        logger.warn(
          { provider: normalizedProvider, timestamp: rawTimestamp },
          "Webhook timestamp expired (replay attack guard).",
        );
        throw new Error("REPLAY_ATTACK");
      }
    }
  }

  // Track delivery IDs or signature digest in Redis (24h TTL)
  const rawDeliveryId = Array.isArray(deliveryId) ? deliveryId[0] : deliveryId;
  const dedupId =
    rawDeliveryId ||
    crypto.createHash("sha256").update(rawSignature).digest("hex");
  const dedupKey = `webhook:dedup:${normalizedProvider}:${dedupId}`;

  const acquired = await redis.set(dedupKey, "1", "EX", 86400, "NX");
  if (acquired !== "OK") {
    logger.warn(
      { provider: normalizedProvider, dedupId },
      "Duplicate webhook delivery detected (replay attack guard).",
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

  // 5. Resolve secret: Connection-specific secret from DB or global securityConfig.erpWebhookSecret
  let resolvedSecret = securityConfig.erpWebhookSecret;
  let connection: { id: string; tenantId: string } | null = null;

  if (connectionId || tenantId) {
    const dbConn = await withSystemRlsBypass(() =>
      prisma.erpConnection.findFirst({
        where: {
          OR: [
            ...(connectionId ? [{ id: connectionId }] : []),
            ...(tenantId
              ? [
                  {
                    tenantId,
                    provider: normalizedProvider.includes("quickbooks")
                      ? "quickbooks_online"
                      : normalizedProvider.includes("sage")
                        ? "sage_300"
                        : normalizedProvider,
                  },
                ]
              : []),
          ],
          deletedAt: null,
        },
        select: { id: true, tenantId: true, webhookSecret: true },
      }),
    );

    if (dbConn) {
      connection = { id: dbConn.id, tenantId: dbConn.tenantId };
      if (dbConn.webhookSecret) {
        resolvedSecret = dbConn.webhookSecret;
      }
    }
  }

  if (!resolvedSecret) {
    logger.error("ERP webhook secret is not configured.");
    throw new Error("UNAUTHORIZED");
  }

  // 6. Verify signature (supports Hex and Base64)
  const isValid = verifySignature(rawBody, resolvedSecret, rawSignature);
  if (!isValid) {
    logger.warn(
      { provider: normalizedProvider },
      "Invalid webhook signature received.",
    );
    throw new Error("UNAUTHORIZED");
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
