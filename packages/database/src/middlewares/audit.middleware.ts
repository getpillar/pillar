import {
  appendTamperEvidentAuditLog,
  type AuditLogWriterClient,
} from "../audit-hash.js";
import type { PrismaMiddleware, DynamicPrisma } from "./middleware.types.js";

const SENSITIVE_KEYS = new Set([
  "credentials",
  "refreshtoken",
  "webhooksecret",
  "password",
  "passwordhash",
  "accesstoken",
  "token",
  "secret",
  "privatekey",
  "apikey",
]);

/**
 * Financial, governance, and identity models whose updates/deletes must ALWAYS
 * record before/after snapshots even when `captureOldData` is not set in context.
 */
export const REGULATED_AUDIT_MODELS = new Set([
  "PaymentApplication",
  "CheckRun",
  "CheckRunItem",
  "Expense",
  "BudgetItem",
  "BudgetTransfer",
  "ChangeOrder",
  "PurchaseOrder",
  "VendorInvoice",
  "RetainageRecord",
  "LienWaiver",
  "FinancialLedgerRecord",
  "TenantMembership",
  "User",
  "Invitation",
  "ErpConnection",
  "Subscription",
]);

const MAX_BULK_AUDIT_RECORDS = 500;

export const redactSensitiveAuditData = (data: unknown): unknown => {
  if (!data || typeof data !== "object") return data;
  if (Array.isArray(data)) return data.map(redactSensitiveAuditData);

  const redacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.has(lowerKey)) {
      redacted[key] = "[REDACTED]";
    } else if (value && typeof value === "object") {
      redacted[key] = redactSensitiveAuditData(value);
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
};

function sanitizeAuditSnapshot(
  snapshot: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!snapshot) return null;
  return redactSensitiveAuditData(
    JSON.parse(JSON.stringify(snapshot)),
  ) as Record<string, unknown>;
}

function buildScopedWhere(
  whereArgs: Record<string, unknown> | undefined,
  model: string,
  tenantId: string,
  tenantModels: string[],
  softDeletableModels: string[],
): Record<string, unknown> {
  const auditWhere: Record<string, unknown> = whereArgs ? { ...whereArgs } : {};
  if (tenantModels.includes(model)) {
    auditWhere.tenantId = tenantId;
  }
  if (
    softDeletableModels.includes(model) &&
    auditWhere.deletedAt === undefined
  ) {
    auditWhere.deletedAt = null;
  }
  return auditWhere;
}

export const auditMiddleware: PrismaMiddleware = async (params, next) => {
  const { model, operation, args, context } = params;
  const {
    tenantId,
    userId,
    tx,
    basePrisma,
    tenantModels,
    softDeletableModels,
    dbLogger,
    captureOldData,
  } = context;

  let oldData: Record<string, unknown> | null = null;
  let preFetchedBulkRecords: Record<string, unknown>[] | null = null;

  const isMutation = [
    "create",
    "update",
    "delete",
    "upsert",
    "createMany",
    "updateMany",
    "deleteMany",
  ].includes(operation);
  const isAuditable = Boolean(
    tenantId && model !== "SystemAuditLog" && model !== "ActivityLog",
  );
  const shouldCaptureBefore =
    Boolean(captureOldData) || REGULATED_AUDIT_MODELS.has(model);

  const currentClient = tx || basePrisma;
  const delegateKey = model.charAt(0).toLowerCase() + model.slice(1);
  // eslint-disable-next-line security/detect-object-injection
  const delegate = (currentClient as unknown as DynamicPrisma)?.[delegateKey];

  if (isAuditable && tenantId && isMutation && shouldCaptureBefore) {
    const whereArgs = args.where as Record<string, unknown> | undefined;

    if (["update", "upsert"].includes(operation) && whereArgs) {
      const hasSingleFilter =
        Boolean(whereArgs.id) || Object.keys(whereArgs).length > 0;
      if (hasSingleFilter && typeof delegate?.findFirst === "function") {
        try {
          const singleWhere = whereArgs.id
            ? buildScopedWhere(
                { id: whereArgs.id },
                model,
                tenantId,
                tenantModels,
                softDeletableModels,
              )
            : buildScopedWhere(
                whereArgs,
                model,
                tenantId,
                tenantModels,
                softDeletableModels,
              );
          oldData = (await delegate.findFirst({
            where: singleWhere,
          })) as Record<string, unknown> | null;
        } catch (e) {
          dbLogger.error(`Audit log pre-fetch failed for ${model}`, e);
        }
      }
    } else if (
      ["updateMany", "deleteMany"].includes(operation) &&
      typeof delegate?.findMany === "function"
    ) {
      try {
        const bulkWhere = buildScopedWhere(
          whereArgs,
          model,
          tenantId,
          tenantModels,
          softDeletableModels,
        );
        const rows = await delegate.findMany({
          where: bulkWhere,
          take: MAX_BULK_AUDIT_RECORDS,
        });
        if (Array.isArray(rows) && rows.length > 0) {
          preFetchedBulkRecords = rows as Record<string, unknown>[];
        }
      } catch (e) {
        dbLogger.error(`Audit log bulk pre-fetch failed for ${model}`, e);
      }
    }
  }

  const result = await next();

  if (isAuditable && tenantId && isMutation) {
    const entries: Array<{
      recordId: string;
      oldData: Record<string, unknown> | null;
      newData: Record<string, unknown> | null;
    }> = [];

    try {
      if (["create", "update", "upsert"].includes(operation)) {
        const newData = result as Record<string, unknown> | null;
        const where = args.where as Record<string, unknown> | undefined;
        const recordId =
          (newData?.id as string) || (where?.id as string) || "unknown";
        entries.push({ recordId, oldData, newData });
      } else if (operation === "delete") {
        const where = args.where as Record<string, unknown> | undefined;
        if (!oldData && result && typeof result === "object") {
          oldData = result as Record<string, unknown>;
        }
        const recordId =
          (oldData?.id as string) || (where?.id as string) || "unknown";
        entries.push({ recordId, oldData, newData: null });
      } else if (
        ["updateMany", "deleteMany"].includes(operation) &&
        preFetchedBulkRecords &&
        preFetchedBulkRecords.length > 0
      ) {
        const updatePatch =
          operation === "updateMany" &&
          args.data &&
          typeof args.data === "object"
            ? (args.data as Record<string, unknown>)
            : null;
        for (const row of preFetchedBulkRecords) {
          const recId = typeof row.id === "string" && row.id ? row.id : "bulk";
          entries.push({
            recordId: recId,
            oldData: row,
            newData: updatePatch ? { ...row, ...updatePatch } : null,
          });
        }
      } else if (operation === "createMany" && Array.isArray(result)) {
        for (const item of result as Record<string, unknown>[]) {
          const recId =
            typeof item?.id === "string" && item.id ? item.id : "bulk";
          entries.push({
            recordId: recId,
            oldData: null,
            newData: item ?? null,
          });
        }
      } else {
        const batchNewData =
          operation === "createMany"
            ? ({
                result,
                data: Array.isArray(args.data)
                  ? (args.data as unknown[]).slice(0, 50)
                  : args.data,
              } as Record<string, unknown>)
            : (result as Record<string, unknown> | null);
        entries.push({
          recordId: "bulk",
          oldData: null,
          newData: batchNewData ?? null,
        });
      }
    } catch (e) {
      dbLogger.error(`Audit log snapshot building failed for ${model}`, e);
    }

    const txAuditClient = tx as unknown as AuditLogWriterClient | undefined;
    const canPersistSync = Boolean(
      txAuditClient?.systemAuditLog &&
      typeof txAuditClient.systemAuditLog.create === "function",
    );

    for (const entry of entries) {
      const safeOldData = sanitizeAuditSnapshot(entry.oldData);
      const safeNewData = sanitizeAuditSnapshot(entry.newData);

      let persistedMeta:
        | {
            id: string;
            prevHash: string;
            entryHash: string;
            createdAt: Date;
          }
        | undefined;

      if (canPersistSync && txAuditClient) {
        persistedMeta = await appendTamperEvidentAuditLog(txAuditClient, {
          tenantId,
          userId: userId || null,
          action: operation,
          model,
          recordId: entry.recordId,
          oldData: safeOldData,
          newData: safeNewData,
        });
      }

      try {
        context.dbEventEmitter.emit("audit:log", {
          tenantId,
          userId: userId || null,
          action: operation,
          model,
          recordId: entry.recordId,
          oldData: safeOldData,
          newData: safeNewData,
          ...(persistedMeta
            ? {
                id: persistedMeta.id,
                prevHash: persistedMeta.prevHash,
                entryHash: persistedMeta.entryHash,
                createdAt: persistedMeta.createdAt,
                persistedSync: true,
              }
            : {}),
        });

        context.dbEventEmitter.emit("mutation", {
          model,
          operation,
          tenantId,
          userId: userId || null,
          recordId: entry.recordId,
          oldData: safeOldData,
          newData: safeNewData,
        });
      } catch (e) {
        dbLogger.error(`Audit log event emission failed for ${model}`, e);
      }
    }
  }

  return result;
};
