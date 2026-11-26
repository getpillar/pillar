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
  const isMutation = [
    "create",
    "update",
    "delete",
    "upsert",
    "createMany",
    "updateMany",
    "deleteMany",
  ].includes(operation);
  const isAuditable =
    tenantId && model !== "SystemAuditLog" && model !== "ActivityLog";

  // APP-3: Eliminate synchronous pre-fetch SELECT queries.
  // - For 'delete': Prisma returns the deleted row in `result` (via RETURNING *), so oldData
  //   is obtained directly from `result` after next() without any pre-fetch query.
  // - For 'update' / 'upsert': Pre-fetch is only executed if `captureOldData` is explicitly requested in context.
  // - For 'create' / 'createMany' / 'updateMany' / 'deleteMany': Pre-fetch is completely skipped.
  if (
    captureOldData &&
    isAuditable &&
    isMutation &&
    ["update", "upsert"].includes(operation)
  ) {
    const whereArgs = args.where as Record<string, unknown>;
    if (whereArgs?.id) {
      try {
        const auditWhere: Record<string, unknown> = { id: whereArgs.id };
        if (tenantId && tenantModels.includes(model)) {
          auditWhere.tenantId = tenantId;
        }
        if (softDeletableModels.includes(model)) {
          auditWhere.deletedAt = null;
        }

        const currentClient = tx || basePrisma;
        const delegateKey = model.charAt(0).toLowerCase() + model.slice(1);

        // eslint-disable-next-line security/detect-object-injection
        const delegate = (currentClient as unknown as DynamicPrisma)[
          delegateKey
        ];
        oldData = (await delegate?.findFirst({
          where: auditWhere,
        })) as Record<string, unknown> | null;
      } catch (e) {
        dbLogger.error(`Audit log pre-fetch failed for ${model}`, e);
      }
    }
  }

  const result = await next();

  if (isAuditable && isMutation) {
    try {
      let newData: Record<string, unknown> | null = null;
      let recordId = "bulk";

      if (["create", "update"].includes(operation)) {
        newData = result as Record<string, unknown> | null;
        recordId = (newData?.id as string) || "unknown";
      } else if (operation === "delete") {
        const where = args.where as Record<string, unknown>;
        // If oldData was not pre-fetched, capture it directly from the delete result (PostgreSQL RETURNING *)
        if (!oldData && result && typeof result === "object") {
          oldData = result as Record<string, unknown>;
        }
        recordId =
          (oldData?.id as string) || (where?.id as string) || "unknown";
      }

      const safeOldData = oldData
        ? (redactSensitiveAuditData(
            JSON.parse(JSON.stringify(oldData)),
          ) as Record<string, unknown>)
        : null;
      const safeNewData = newData
        ? (redactSensitiveAuditData(
            JSON.parse(JSON.stringify(newData)),
          ) as Record<string, unknown>)
        : null;

      context.dbEventEmitter.emit("audit:log", {
        tenantId,
        userId: userId || null,
        action: operation,
        model,
        recordId,
        oldData: safeOldData,
        newData: safeNewData,
      });

      context.dbEventEmitter.emit("mutation", {
        model,
        operation,
        tenantId,
        userId: userId || null,
        recordId,
        oldData: safeOldData,
        newData: safeNewData,
      });
    } catch (e) {
      dbLogger.error(`Audit log post-processing failed for ${model}`, e);
    }
  }

  return result;
};
