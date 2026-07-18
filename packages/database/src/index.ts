export { PrismaClient } from "@prisma/client";
export * from "@prisma/client";
export * from "./crypto.js";

import { PrismaClient, Prisma } from "@prisma/client";
import { AsyncLocalStorage } from "node:async_hooks";
import { EventEmitter } from "node:events";

export const dbEventEmitter = new EventEmitter();

let dbLogger: { info: Function; warn: Function; error: Function } = console;

export const setDbLogger = (logger: {
  info: Function;
  warn: Function;
  error: Function;
}) => {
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
}>();

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const basePrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = basePrisma;
}

// Minimal DMMF introspection - cache models once at startup
const softDeletableModels = Prisma.dmmf.datamodel.models
  .filter((m) => m.fields.some((f) => f.name === "deletedAt"))
  .map((m) => m.name);

const tenantModels = Prisma.dmmf.datamodel.models
  .filter((m) => m.fields.some((f) => f.name === "tenantId"))
  .map((m) => m.name);

const myExtension = Prisma.defineExtension({
  query: {
    $allModels: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async $allOperations(params: any) {
        const { model, operation, args, query } = params;
        const store = tenantContext.getStore();
        const tenantId = store?.tenantId;
        const telemetry = store?.telemetry;

        // Ensure args exist
        const queryArgs = args || {};

        // Tenant Data Isolation Enforcement
        if (tenantId && tenantModels.includes(model)) {
          if (operation === "create") {
            queryArgs.data = queryArgs.data || {};
            queryArgs.data.tenantId = tenantId;
          } else if (
            operation === "createMany" ||
            operation === "createManyAndReturn"
          ) {
            if (Array.isArray(queryArgs.data)) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              queryArgs.data.forEach((d: any) => (d.tenantId = tenantId));
            } else if (queryArgs.data) {
              queryArgs.data.tenantId = tenantId;
            }
          } else if (operation === "upsert") {
            queryArgs.where = queryArgs.where || {};
            queryArgs.where.tenantId = tenantId;
            if (queryArgs.create) {
              queryArgs.create.tenantId = tenantId;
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
            queryArgs.where = queryArgs.where || {};
            queryArgs.where.tenantId = tenantId;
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

        // Global Soft Delete Enforcement (Root Queries)
        if (softDeletableModels.includes(model)) {
          if (operation === "delete") {
            opToRun = "update";
            queryArgs.data = { deletedAt: new Date() };
          } else if (operation === "deleteMany") {
            opToRun = "updateMany";
            queryArgs.data = queryArgs.data || {};
            queryArgs.data.deletedAt = new Date();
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
            queryArgs.where = queryArgs.where || {};
            if (queryArgs.where.deletedAt === undefined) {
              queryArgs.where.deletedAt = null;
            }
          }
        }

        // Universal Audit Logging (Pre)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let oldData: any = null;
        const isMutation = ["create", "update", "delete"].includes(operation);
        const isAuditable =
          tenantId && model !== "SystemAuditLog" && model !== "ActivityLog";

        if (
          isAuditable &&
          isMutation &&
          ["update", "delete"].includes(operation)
        ) {
          if (queryArgs.where?.id) {
            try {
              // Include tenantId in the audit pre-fetch to prevent cross-tenant
              // data from leaking into audit log snapshots.
              const auditWhere: Record<string, unknown> = {
                id: queryArgs.where.id,
              };
              if (tenantId && tenantModels.includes(model)) {
                auditWhere.tenantId = tenantId;
              }
              if (softDeletableModels.includes(model)) {
                auditWhere.deletedAt = null;
              }
              // eslint-disable-next-line @typescript-eslint/no-explicit-any, security/detect-object-injection
              oldData = await (basePrisma as any)[model].findFirst({
                where: auditWhere,
              });
            } catch (e) {
              dbLogger.error(`Audit log pre-fetch failed for ${model}`, e);
            }
          }
        }

        // Execute the query. Prefer the extension continuation function `query(args)`
        // to preserve the Prisma extension chain. Fall back to basePrisma only when
        // the operation type was rewritten (e.g. delete→update for soft deletes,
        // findUnique→findFirst for tenant-scoped models).
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let result: any;
        const operationWasRewritten = opToRun !== operation;

        // Field-Level Encryption Pre-hook (ErpConnection writes)
        if (model === "ErpConnection") {
          const { encryptField } = await import("./crypto.js");
          if (operation === "create" || operation === "update") {
            if (queryArgs.data?.credentials) {
              queryArgs.data.credentials = encryptField(
                queryArgs.data.credentials as string,
              );
            }
            if (queryArgs.data?.refreshToken) {
              queryArgs.data.refreshToken = encryptField(
                queryArgs.data.refreshToken as string,
              );
            }
            if (queryArgs.data?.webhookSecret) {
              queryArgs.data.webhookSecret = encryptField(
                queryArgs.data.webhookSecret as string,
              );
            }
          } else if (operation === "createMany" || operation === "updateMany") {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const processData = (d: any) => {
              if (d.credentials) d.credentials = encryptField(d.credentials);
              if (d.refreshToken) d.refreshToken = encryptField(d.refreshToken);
              if (d.webhookSecret)
                d.webhookSecret = encryptField(d.webhookSecret);
            };
            if (Array.isArray(queryArgs.data)) {
              queryArgs.data.forEach(processData);
            } else if (queryArgs.data) {
              processData(queryArgs.data);
            }
          }
        }

        const startTime = Date.now();
        if (operationWasRewritten) {
          // Operation type changed (e.g. delete→update, findUnique→findFirst).
          // We must use basePrisma directly since query() is bound to the
          // original operation type.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any, security/detect-object-injection
          result = await (basePrisma as any)[model][opToRun](queryArgs);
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
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const processRecord = (record: any) => {
            if (record?.credentials)
              record.credentials = decryptField(record.credentials);
            if (record?.refreshToken)
              record.refreshToken = decryptField(record.refreshToken);
            if (record?.webhookSecret)
              record.webhookSecret = decryptField(record.webhookSecret);
          };

          if (Array.isArray(result)) {
            result.forEach(processRecord);
          } else {
            processRecord(result);
          }
        }

        // Universal Audit Logging (Post)
        if (isAuditable && isMutation) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            let newData: any = null;
            let recordId = "bulk";

            if (["create", "update"].includes(operation)) {
              newData = result;
              recordId = result?.id || "unknown";
            } else if (operation === "delete") {
              recordId = oldData?.id || queryArgs.where?.id || "unknown";
            }

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (basePrisma as any).systemAuditLog
              .create({
                data: {
                  tenantId,
                  userId: store?.userId || null,
                  action: operation,
                  model,
                  recordId,
                  oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : null,
                  newData: newData ? JSON.parse(JSON.stringify(newData)) : null,
                },
              })
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .catch((e: any) =>
                dbLogger.error("Audit log failed to write:", e),
              );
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
