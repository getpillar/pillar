export { PrismaClient } from "@prisma/client";
export * from "@prisma/client";
export * from "./crypto.js";

import { PrismaClient, Prisma } from "@prisma/client";
import { AsyncLocalStorage } from "node:async_hooks";
import { EventEmitter } from "node:events";
import { serverConfig } from "@pillar/config";

export const dbEventEmitter = new EventEmitter();

export interface DbLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

let dbLogger: DbLogger = console;

export const setDbLogger = (logger: DbLogger) => {
  dbLogger = logger;
};

export interface RequestTelemetry {
  queryCount: number;
  slowQueries: number;
  querySignatures: Record<string, number>;
}

export const tenantContext = new AsyncLocalStorage<{
  tenantId?: string;
  userId?: string;
  telemetry?: RequestTelemetry;
  tx?: Prisma.TransactionClient;
}>();

// TYPE-CAST-REASON: globalThis typing for singleton pattern (prevents multiple Prisma instances in dev)
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const basePrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: serverConfig.nodeEnv === "development" ? ["error", "warn"] : ["error"],
  });

if (serverConfig.nodeEnv !== "production") {
  globalForPrisma.prisma = basePrisma;
}

// Minimal DMMF introspection - cache models once at startup
const softDeletableModels = Prisma.dmmf.datamodel.models
  .filter((m) => m.fields.some((f) => f.name === "deletedAt"))
  .map((m) => m.name);

const tenantModels = Prisma.dmmf.datamodel.models
  .filter((m) => m.fields.some((f) => f.name === "tenantId"))
  .map((m) => m.name);

type DynamicPrisma = Record<
  string,
  {
    findFirst: (args: unknown) => Promise<unknown>;
    [key: string]: (args: unknown) => Promise<unknown>;
  }
>;

type DynamicArgs = Record<string, unknown>;

const myExtension = Prisma.defineExtension({
  query: {
    $allModels: {
      async $allOperations(params: {
        model: string;
        operation: string;
        args: Record<string, unknown>;
        query: (args: unknown) => Promise<unknown>;
      }) {
        const { model, operation, args, query } = params;
        const store = tenantContext.getStore();
        const tenantId = store?.tenantId;
        const telemetry = store?.telemetry;

        // Ensure args exist
        const queryArgs = (args as DynamicArgs) || {};

        // Tenant Data Isolation Enforcement
        if (tenantId && tenantModels.includes(model)) {
          if (operation === "create") {
            const data = (queryArgs.data as DynamicArgs) || {};
            data.tenantId = tenantId;
            queryArgs.data = data;
          } else if (
            operation === "createMany" ||
            operation === "createManyAndReturn"
          ) {
            if (Array.isArray(queryArgs.data)) {
              (queryArgs.data as DynamicArgs[]).forEach(
                (d) => (d.tenantId = tenantId),
              );
            } else if (queryArgs.data) {
              const data = queryArgs.data as DynamicArgs;
              data.tenantId = tenantId;
            }
          } else if (operation === "upsert") {
            const where = (queryArgs.where as DynamicArgs) || {};
            where.tenantId = tenantId;
            queryArgs.where = where;

            if (queryArgs.create) {
              const create = queryArgs.create as DynamicArgs;
              create.tenantId = tenantId;
            }
            if (queryArgs.update) {
              // Usually not needed for update if injected in where, but safe
              // queryArgs.update.tenantId = tenantId;
            }
          } else if (
            [
              "findMany",
              "findFirst",
              "count",
              "aggregate",
              "updateMany",
              "deleteMany",
              "update",
              "delete",
              "findUnique",
              "findUniqueOrThrow",
              "findFirstOrThrow",
            ].includes(operation)
          ) {
            const where = (queryArgs.where as DynamicArgs) || {};
            where.tenantId = tenantId;
            queryArgs.where = where;
          }
        }

        // Only rewrite findUnique → findFirst for tenant-scoped models where
        // we injected tenantId into the where clause (tenantId is not part of
        // the @id / @@unique constraint, so findUnique would reject it).
        // Non-tenant models keep their original findUnique semantics.
        let opToRun = operation;
        const needsFindRewrite =
          ["findUnique", "findUniqueOrThrow"].includes(operation) &&
          tenantId &&
          tenantModels.includes(model);
        if (needsFindRewrite) {
          opToRun =
            operation === "findUnique" ? "findFirst" : "findFirstOrThrow";
        }

        // Global Soft Delete Enforcement
        if (softDeletableModels.includes(model)) {
          if (operation === "delete") {
            opToRun = "update";
            queryArgs.data = { deletedAt: new Date() };
          } else if (operation === "deleteMany") {
            opToRun = "updateMany";
            const data = (queryArgs.data as DynamicArgs) || {};
            data.deletedAt = new Date();
            queryArgs.data = data;
          } else if (
            [
              "findMany",
              "findFirst",
              "count",
              "aggregate",
              "findFirstOrThrow",
              "findUnique",
              "findUniqueOrThrow",
            ].includes(operation)
          ) {
            const where = (queryArgs.where as DynamicArgs) || {};
            if (where.deletedAt === undefined) {
              where.deletedAt = null;
            }
            queryArgs.where = where;
          }
        }

        // Universal Audit Logging (Pre)
        let oldData: Record<string, unknown> | null = null;
        const isMutation = ["create", "update", "delete"].includes(operation);
        const isAuditable =
          tenantId && model !== "SystemAuditLog" && model !== "ActivityLog";

        if (
          isAuditable &&
          isMutation &&
          ["update", "delete"].includes(operation)
        ) {
          const whereArgs = queryArgs.where as Record<string, unknown>;
          if (whereArgs?.id) {
            try {
              // Include tenantId in the audit pre-fetch to prevent cross-tenant
              // data from leaking into audit log snapshots.
              const auditWhere: Record<string, unknown> = {
                id: whereArgs.id,
              };
              if (tenantId && tenantModels.includes(model)) {
                auditWhere.tenantId = tenantId;
              }
              if (softDeletableModels.includes(model)) {
                auditWhere.deletedAt = null;
              }
              // eslint-disable-next-line security/detect-object-injection
              // TYPE-CAST-REASON: Dynamic Prisma model access (no typed API)
              const currentClient = store?.tx || basePrisma;
              oldData = (await (currentClient as unknown as DynamicPrisma)[
                model
              ]?.findFirst({
                where: auditWhere,
              })) as Record<string, unknown> | null;
            } catch (e) {
              dbLogger.error(`Audit log pre-fetch failed for ${model}`, e);
            }
          }
        }

        // Execute the query. Prefer the extension continuation function `query(args)`
        // to preserve the Prisma extension chain. Fall back to basePrisma only when
        // to preserve the Prisma extension chain. Fall back to basePrisma only when
        // the operation type was rewritten (e.g. delete→update for soft deletes,
        // findUnique→findFirst for tenant-scoped models).
        let result: unknown;
        const operationWasRewritten = opToRun !== operation;

        // Field-Level Encryption Pre-hook (ErpConnection writes)
        if (model === "ErpConnection") {
          const { encryptField } = await import("./crypto.js");
          if (operation === "create" || operation === "update") {
            const data = queryArgs.data as DynamicArgs;
            if (data?.credentials) {
              data.credentials = encryptField(data.credentials as string);
            }
            if (data?.refreshToken) {
              data.refreshToken = encryptField(data.refreshToken as string);
            }
            if (data?.webhookSecret) {
              data.webhookSecret = encryptField(data.webhookSecret as string);
            }
          } else if (operation === "createMany" || operation === "updateMany") {
            const processData = (d: DynamicArgs) => {
              if (d.credentials)
                d.credentials = encryptField(d.credentials as string);
              if (d.refreshToken)
                d.refreshToken = encryptField(d.refreshToken as string);
              if (d.webhookSecret)
                d.webhookSecret = encryptField(d.webhookSecret as string);
            };
            if (Array.isArray(queryArgs.data)) {
              (queryArgs.data as DynamicArgs[]).forEach(processData);
            } else if (queryArgs.data) {
              processData(queryArgs.data as DynamicArgs);
            }
          }
        }

        const startTime = Date.now();
        if (operationWasRewritten) {
          // Operation type changed (e.g. delete→update, findUnique→findFirst).
          // We must use basePrisma directly since query() is bound to the
          // original operation type.
          // eslint-disable-next-line security/detect-object-injection
          // TYPE-CAST-REASON: Dynamic Prisma model access (no typed API)
          const currentClient = store?.tx || basePrisma;
          result = await (currentClient as unknown as DynamicPrisma)[model]?.[
            opToRun
          ]?.(queryArgs);
        } else {
          // Use the extension continuation to preserve the chain.
          result = await query(queryArgs);
        }
        const duration = Date.now() - startTime;

        // Telemetry & N+1 Detection
        if (telemetry && model && operation) {
          telemetry.queryCount++;

          if (duration > 200) {
            telemetry.slowQueries++;
            dbLogger.warn(
              `[Slow Query] ${model}.${operation} took ${duration}ms`,
            );
          }

          const signature = `${model}.${operation}`;
          // eslint-disable-next-line security/detect-object-injection
          telemetry.querySignatures[signature] =
            // eslint-disable-next-line security/detect-object-injection
            (telemetry.querySignatures[signature] || 0) + 1;

          // eslint-disable-next-line security/detect-object-injection
          if (telemetry.querySignatures[signature] === 15) {
            dbLogger.warn(
              `[N+1 Anomaly] High query volume detected: ${signature} has executed 15 times in the current request. Use 'include' or batch fetching.`,
            );
          }
        }

        // Field-Level Encryption Post-hook (ErpConnection reads)
        if (model === "ErpConnection" && result) {
          const { decryptField } = await import("./crypto.js");
          const processRecord = (record: DynamicArgs) => {
            if (record?.credentials)
              record.credentials = decryptField(record.credentials as string);
            if (record?.refreshToken)
              record.refreshToken = decryptField(record.refreshToken as string);
            if (record?.webhookSecret)
              record.webhookSecret = decryptField(
                record.webhookSecret as string,
              );
          };

          if (Array.isArray(result)) {
            (result as DynamicArgs[]).forEach(processRecord);
          } else {
            processRecord(result as DynamicArgs);
          }
        }

        // Universal Audit Logging (Post)
        if (isAuditable && isMutation) {
          try {
            let newData: Record<string, unknown> | null = null;
            let recordId = "bulk";

            if (["create", "update"].includes(operation)) {
              newData = result as Record<string, unknown> | null;
              recordId = (newData?.id as string) || "unknown";
            } else if (operation === "delete") {
              const where = queryArgs.where as Record<string, unknown>;
              recordId =
                (oldData?.id as string) || (where?.id as string) || "unknown";
            }

            // TYPE-CAST-REASON: Dynamic Prisma model access (no typed API)
            const auditModel = (basePrisma as unknown as DynamicPrisma)
              .systemAuditLog;
            if (auditModel && auditModel.create) {
              auditModel
                .create({
                  data: {
                    tenantId,
                    userId: store?.userId || null,
                    action: operation,
                    model,
                    recordId,
                    oldData: oldData
                      ? JSON.parse(JSON.stringify(oldData))
                      : null,
                    newData: newData
                      ? JSON.parse(JSON.stringify(newData))
                      : null,
                  },
                })
                .catch((e: unknown) =>
                  dbLogger.error("Audit log failed to write:", e),
                );
            }
          } catch (e) {
            dbLogger.error(`Audit log post-processing failed for ${model}`, e);
          }
        }

        // Cache Invalidation Event Emission
        if (isMutation && tenantId) {
          dbEventEmitter.emit("mutation", { model, operation, tenantId });
        }

        return result;
      },
    },
  },
});

export const prisma = basePrisma.$extends(
  myExtension,
) as unknown as PrismaClient;

export async function runInTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: {
    maxWait?: number;
    timeout?: number;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
): Promise<T> {
  const store = tenantContext.getStore() || {};
  return prisma.$transaction(async (tx) => {
    return tenantContext.run({ ...store, tx }, () => fn(tx));
  }, options);
}
