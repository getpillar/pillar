export { PrismaClient } from "@prisma/client";
export * from "@prisma/client";
export * from "./crypto.js";
export * from "./audit-hash.js";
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
} from "./middlewares/middleware.types.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { EventEmitter } from "node:events";
import { dbConfig, serverConfig } from "@pillar/config";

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
  allowedProjectIds?: string[];
  telemetry?: RequestTelemetry;
  tx?: Prisma.TransactionClient;
  captureOldData?: boolean;
  bypassRls?: boolean;
}>();

// TYPE-CAST-REASON: globalThis typing for singleton pattern (prevents multiple Prisma instances in dev)
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export function buildPrismaClientOptions(options?: {
  datasourceUrl?: string;
  nodeEnv?: string;
}): Prisma.PrismaClientOptions {
  const datasourceUrl =
    options && "datasourceUrl" in options
      ? options.datasourceUrl
      : dbConfig.url;
  const nodeEnv = options?.nodeEnv ?? serverConfig.nodeEnv;

  return {
    ...(datasourceUrl ? { datasourceUrl } : {}),
    log: nodeEnv === "development" ? ["error", "warn"] : ["error"],
  };
}

export const basePrisma =
  globalForPrisma.prisma ?? new PrismaClient(buildPrismaClientOptions());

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
  encryptionMiddleware,
  auditMiddleware,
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

// Helper to map model delegate keys (camelCase) to DMMF model names (PascalCase)
const modelDelegateMap = new Map<string, string>();
for (const m of Prisma.dmmf.datamodel.models) {
  const delegateKey = m.name.charAt(0).toLowerCase() + m.name.slice(1);
  modelDelegateMap.set(delegateKey, m.name);
  modelDelegateMap.set(m.name, m.name);
}

const IS_EXTENDED_TX = Symbol("IS_EXTENDED_TX");

export interface ExecuteMiddlewarePipelineOptions {
  model: string;
  operation: string;
  args: Record<string, unknown>;
  query?: (args: unknown) => Promise<unknown>;
  tx?: Prisma.TransactionClient;
  rawDelegate?: unknown;
  delegateKey?: string;
}

export async function executeInMiddlewarePipeline(
  options: ExecuteMiddlewarePipelineOptions,
): Promise<unknown> {
  const { model, operation, args, query, tx, rawDelegate, delegateKey } =
    options;
  const store = tenantContext.getStore();
  const activeTx = tx ?? store?.tx;

  const context: MiddlewareContext = {
    tenantId: store?.tenantId,
    userId: store?.userId,
    telemetry: store?.telemetry,
    tx: activeTx,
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
    query:
      query ||
      (async (finalArgs) => {
        const currentClient = activeTx || basePrisma;
        const key =
          delegateKey ?? model.charAt(0).toLowerCase() + model.slice(1);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, security/detect-object-injection
        const clientObj = currentClient as unknown as Record<string, unknown>;
        // eslint-disable-next-line security/detect-object-injection
        const delegate = clientObj[key] ?? rawDelegate;
        // eslint-disable-next-line security/detect-object-injection
        return (
          delegate as Record<string, (...a: unknown[]) => Promise<unknown>>
        )?.[operation]?.(finalArgs);
      }),
    context,
    opToRun: operation,
    operationWasRewritten: false,
  };

  const dispatch = async (i: number): Promise<unknown> => {
    if (i === middlewares.length) {
      const currentClient = context.tx || basePrisma;
      if (context.tx || middlewareParams.operationWasRewritten || !query) {
        const key =
          middlewareParams.model.charAt(0).toLowerCase() +
          middlewareParams.model.slice(1);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, security/detect-object-injection
        const clientObj = currentClient as unknown as Record<string, unknown>;
        // eslint-disable-next-line security/detect-object-injection
        const delegate = clientObj[key] ?? rawDelegate;
        // eslint-disable-next-line security/detect-object-injection
        return (
          delegate as Record<string, (...a: unknown[]) => Promise<unknown>>
        )?.[middlewareParams.opToRun]?.(middlewareParams.args);
      } else {
        return query(middlewareParams.args);
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion, security/detect-object-injection
    return middlewares[i]!(middlewareParams, () => dispatch(i + 1));
  };

  // Enforce PostgreSQL engine-level RLS across ALL tenant-scoped operations (both reads and writes)
  // as well as TenantMembership self-lookups by userId and explicit system RLS bypass blocks [SEC-03].
  // Injects transaction-local (`is_local = true`) GUCs in a single batched SELECT set_config(...) call
  // so PgBouncer transaction pooling resets context cleanly on commit without cross-request bleed.
  const needsTenantRlsTx =
    tenantModels.includes(model) &&
    (Boolean(store?.tenantId) ||
      (Boolean(store?.userId) && model === "TenantMembership"));

  if (!store?.tx && !tx && (store?.bypassRls === true || needsTenantRlsTx)) {
    return basePrisma.$transaction(
      async (rawTx) => {
        if (store?.bypassRls === true) {
          await rawTx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true);`;
        } else if (store?.tenantId) {
          if (store.userId) {
            await rawTx.$executeRaw`SELECT set_config('app.current_tenant_id', ${store.tenantId}, true), set_config('app.current_user_id', ${store.userId}, true);`;
          } else {
            await rawTx.$executeRaw`SELECT set_config('app.current_tenant_id', ${store.tenantId}, true);`;
          }
        } else if (store?.userId) {
          await rawTx.$executeRaw`SELECT set_config('app.current_user_id', ${store.userId}, true);`;
        }
        context.tx = rawTx;
        return tenantContext.run({ ...store, tx: rawTx }, () => dispatch(0));
      },
      { maxWait: 5000, timeout: DEFAULT_STATEMENT_TIMEOUT_MS },
    );
  }

  return dispatch(0);
}

/**
 * Wraps a Prisma TransactionClient in a proxy that routes all model operations through
 * Pillar's Prisma middlewares (tenant isolation, soft deletion, field encryption,
 * audit logging, pagination safety, and telemetry) even though Prisma 5+ TransactionClient
 * does not support $extends natively.
 */
export function createTransactionClient(
  rawTx: Prisma.TransactionClient,
): Prisma.TransactionClient {
  if (!rawTx || typeof rawTx !== "object") {
    return rawTx;
  }
  // eslint-disable-next-line security/detect-object-injection
  if ((rawTx as unknown as Record<symbol, boolean>)[IS_EXTENDED_TX]) {
    return rawTx;
  }

  const delegateCache = new Map<string, unknown>();

  return new Proxy(rawTx as object, {
    get(target, prop, receiver) {
      if (prop === IS_EXTENDED_TX) {
        return true;
      }

      // Preserve Symbols and special Prisma top-level methods ($executeRaw, $queryRaw, etc.)
      if (
        typeof prop === "symbol" ||
        (typeof prop === "string" && prop.startsWith("$"))
      ) {
        const orig = Reflect.get(target, prop, receiver);
        if (typeof orig === "function") {
          return orig.bind(target);
        }
        return orig;
      }

      if (typeof prop !== "string") {
        return Reflect.get(target, prop, receiver);
      }

      const cached = delegateCache.get(prop);
      if (cached) {
        return cached;
      }

      const rawDelegate = Reflect.get(target, prop, receiver);
      if (
        !rawDelegate ||
        (typeof rawDelegate !== "object" && typeof rawDelegate !== "function")
      ) {
        return rawDelegate;
      }

      const modelName =
        modelDelegateMap.get(prop) ??
        prop.charAt(0).toUpperCase() + prop.slice(1);

      const modelProxy = new Proxy(rawDelegate, {
        get(delegateTarget, operation, delegateReceiver) {
          if (typeof operation === "symbol") {
            return Reflect.get(delegateTarget, operation, delegateReceiver);
          }

          const origOp = Reflect.get(
            delegateTarget,
            operation,
            delegateReceiver,
          );
          if (typeof origOp !== "function") {
            return origOp;
          }

          return async function (args: Record<string, unknown> = {}) {
            return executeInMiddlewarePipeline({
              model: modelName,
              operation,
              args,
              tx: rawTx,
              rawDelegate,
              delegateKey: prop,
            });
          };
        },
      });

      delegateCache.set(prop, modelProxy);
      return modelProxy;
    },
  }) as unknown as Prisma.TransactionClient;
}

export const dbExtensionDefinition = {
  query: {
    $allModels: {
      async $allOperations(params: {
        model: string;
        operation: string;
        args: Record<string, unknown>;
        query: (args: unknown) => Promise<unknown>;
      }) {
        return executeInMiddlewarePipeline({
          model: params.model,
          operation: params.operation,
          args: params.args,
          query: params.query,
        });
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
        : createTransactionClient(store.tx);
    return fn(txClient as unknown as Prisma.TransactionClient);
  }
  return basePrisma.$transaction(
    async (rawTx) => {
      // Inject PostgreSQL session configuration for Row-Level Security (RLS)
      if (store.bypassRls === true) {
        await rawTx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true);`;
      }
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
          : createTransactionClient(rawTx);
      return tenantContext.run({ ...store, tx: rawTx }, () =>
        fn(txClient as unknown as Prisma.TransactionClient),
      );
    },
    {
      ...options,
      maxWait: options?.maxWait ?? 5000,
    },
  );
}

export const DEFAULT_STATEMENT_TIMEOUT_MS = 15_000;

/**
 * Checks whether an error was caused by PostgreSQL cancelling a query due to `statement_timeout` (SQLSTATE 57014).
 */
export function isStatementTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as {
    code?: string;
    message?: string;
    meta?: { code?: string };
  };
  if (err.code === "57014" || err.meta?.code === "57014") {
    return true;
  }
  return (
    typeof err.message === "string" &&
    err.message.toLowerCase().includes("statement timeout")
  );
}

/**
 * Executes queries inside an interactive transaction with a PostgreSQL-enforced
 * `statement_timeout` (`is_local = true` for PgBouncer transaction pool compatibility),
 * ensuring timed-out queries abort inside PostgreSQL instead of saturating DB CPU.
 */
export async function withStatementTimeout<T>(
  timeoutMs: number,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: {
    maxWait?: number;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
): Promise<T> {
  const safeTimeoutMs = Math.max(1, Math.floor(timeoutMs));
  const txTimeoutMs = Math.max(safeTimeoutMs + 2000, 10_000);
  return runInTransaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('statement_timeout', ${String(safeTimeoutMs)}, true);`;
      return fn(tx);
    },
    {
      maxWait: options?.maxWait,
      timeout: txTimeoutMs,
      isolationLevel: options?.isolationLevel,
    },
  );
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

/**
 * Executes a tightly scoped unauthenticated/bootstrap database operation (e.g. login lookup,
 * invitation token validation, Stripe/ERP webhook tenant resolution, or public portal token resolution)
 * inside an isolated transaction with `set_config('app.bypass_rls', 'on', true)` so least-privilege
 * `NOBYPASSRLS` application roles can resolve tenant identity prior to setting `app.current_tenant_id`.
 */
export async function withSystemRlsBypass<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: {
    maxWait?: number;
    timeout?: number;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
): Promise<T> {
  const store = tenantContext.getStore() || {};
  if (store.tx && store.bypassRls === true) {
    return fn(createTransactionClient(store.tx));
  }
  return basePrisma.$transaction(async (rawTx) => {
    await rawTx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true);`;
    const txClient =
      typeof (rawTx as unknown as { $extends?: unknown }).$extends ===
      "function"
        ? (rawTx as unknown as PrismaClient).$extends(myExtension)
        : createTransactionClient(rawTx);
    return tenantContext.run({ ...store, tx: rawTx, bypassRls: true }, () =>
      fn(txClient as unknown as Prisma.TransactionClient),
    );
  }, options);
}
