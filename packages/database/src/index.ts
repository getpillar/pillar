export { PrismaClient } from "@prisma/client";
export * from "@prisma/client";
export * from "./crypto.js";
export * from "./middlewares/pagination-safety.middleware.js";
export * from "./middlewares/soft-delete.middleware.js";
export * from "./middlewares/tenant.middleware.js";
export * from "./middlewares/encryption.middleware.js";
export * from "./middlewares/audit.middleware.js";
export * from "./middlewares/telemetry.middleware.js";
export type {
  PrismaMiddlewareParams,
  PrismaMiddleware,
  MiddlewareContext,
} from "./middlewares/middleware.types.js";

import { PrismaClient, Prisma } from "@prisma/client";

import { tenantMiddleware } from "./middlewares/tenant.middleware.js";
import { softDeleteMiddleware } from "./middlewares/soft-delete.middleware.js";
import { paginationSafetyMiddleware } from "./middlewares/pagination-safety.middleware.js";
import { auditMiddleware } from "./middlewares/audit.middleware.js";
import { encryptionMiddleware } from "./middlewares/encryption.middleware.js";
import { telemetryMiddleware } from "./middlewares/telemetry.middleware.js";
import type {
  PrismaMiddlewareParams,
  MiddlewareContext,
  DynamicArgs,
  DynamicPrisma,
} from "./middlewares/middleware.types.js";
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
  captureOldData?: boolean;
}>();

// TYPE-CAST-REASON: globalThis typing for singleton pattern (prevents multiple Prisma instances in dev)
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const basePrisma =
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

const middlewares = [
  tenantMiddleware,
  softDeleteMiddleware,
  paginationSafetyMiddleware,
  auditMiddleware,
  encryptionMiddleware,
  telemetryMiddleware,
];

export const MUTATION_OPERATIONS = new Set([
  "create",
  "createMany",
  "update",
  "updateMany",
  "upsert",
  "delete",
  "deleteMany",
]);

export const dbExtensionDefinition = {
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

        const context: MiddlewareContext = {
          tenantId: store?.tenantId,
          userId: store?.userId,
          telemetry: store?.telemetry,
          tx: store?.tx,
          basePrisma,
          dbLogger,
          tenantModels,
          softDeletableModels,
          dbEventEmitter,
          captureOldData: store?.captureOldData,
        };

        const middlewareParams: PrismaMiddlewareParams = {
          model,
          operation,
          args: (args as DynamicArgs) || {},
          query,
          context,
          opToRun: operation,
          operationWasRewritten: false,
        };

        const dispatch = async (i: number): Promise<unknown> => {
          if (i === middlewares.length) {
            const currentClient = context.tx || basePrisma;
            if (context.tx || middlewareParams.operationWasRewritten) {
              const delegateKey =
                middlewareParams.model.charAt(0).toLowerCase() +
                middlewareParams.model.slice(1);
              // eslint-disable-next-line security/detect-object-injection
              const delegate = (currentClient as unknown as DynamicPrisma)[
                delegateKey
              ];
              // eslint-disable-next-line security/detect-object-injection
              return delegate?.[middlewareParams.opToRun]?.(
                middlewareParams.args,
              );
            } else {
              return query(middlewareParams.args);
            }
          }
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion, security/detect-object-injection
          return middlewares[i]!(middlewareParams, () => dispatch(i + 1));
        };

        // If running a mutation in an active tenant context on a tenant-scoped model outside an interactive transaction,
        // execute within an isolated mini-transaction that injects session RLS variables (defense-in-depth for writes).
        // Pure read operations (findMany, findFirst, findUnique, count, aggregate, groupBy) bypass transaction wrapping
        // and rely on tenantMiddleware's strict where.tenantId injection, executing in a single database round-trip [PERF-01].
        if (
          !store?.tx &&
          store?.tenantId &&
          tenantModels.includes(model) &&
          MUTATION_OPERATIONS.has(operation)
        ) {
          return basePrisma.$transaction(async (rawTx) => {
            await rawTx.$executeRaw`SELECT set_config('app.current_tenant_id', ${store.tenantId}, true);`;
            if (store.userId) {
              await rawTx.$executeRaw`SELECT set_config('app.current_user_id', ${store.userId}, true);`;
            }
            context.tx = rawTx;
            return tenantContext.run({ ...store, tx: rawTx }, () =>
              dispatch(0),
            );
          });
        }

        return dispatch(0);
      },
    },
  },
};

export const myExtension = Prisma.defineExtension(dbExtensionDefinition);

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
  if (store.tx) {
    const txClient =
      typeof (store.tx as unknown as { $extends?: unknown }).$extends ===
      "function"
        ? (store.tx as unknown as PrismaClient).$extends(myExtension)
        : store.tx;
    return fn(txClient as unknown as Prisma.TransactionClient);
  }
  return basePrisma.$transaction(async (rawTx) => {
    // Inject PostgreSQL session configuration for Row-Level Security (RLS)
    if (store.tenantId) {
      await rawTx.$executeRaw`SELECT set_config('app.current_tenant_id', ${store.tenantId}, true);`;
    }
    if (store.userId) {
      await rawTx.$executeRaw`SELECT set_config('app.current_user_id', ${store.userId}, true);`;
    }
    const txClient =
      typeof (rawTx as unknown as { $extends?: unknown }).$extends ===
      "function"
        ? (rawTx as unknown as PrismaClient).$extends(myExtension)
        : rawTx;
    return tenantContext.run({ ...store, tx: rawTx }, () =>
      fn(txClient as unknown as Prisma.TransactionClient),
    );
  }, options);
}

/**
 * Executes a callback within an interactive transaction guaranteed to configure
 * PostgreSQL session settings (`app.current_tenant_id` and optionally `app.current_user_id`)
 * enforcing Row-Level Security (RLS) policies at the database engine level.
 */
export async function withTenantRls<T>(
  tenantId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: {
    userId?: string;
    maxWait?: number;
    timeout?: number;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
): Promise<T> {
  const store = tenantContext.getStore() || {};
  return tenantContext.run(
    {
      ...store,
      tenantId,
      userId: options?.userId ?? store.userId,
    },
    () => runInTransaction(fn, options),
  );
}
