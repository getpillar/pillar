import type {
  PrismaMiddleware,
  PrismaMiddlewareParams,
  DynamicArgs,
} from "./middleware.types.js";

const WHERE_OPERATIONS = new Set([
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
]);

// Helper functions to safely encapsulate the 'Record<string, unknown>' type casts.
// Note: Existing tenantId is intentionally overwritten to ensure the request
// context is authoritative and prevent cross-tenant writes.
function injectTenantIntoData(args: DynamicArgs, tenantId: string): void {
  const data = (args.data as Record<string, unknown>) || {};
  data.tenantId = tenantId;
  args.data = data;
}

function injectTenantIntoCreateMany(args: DynamicArgs, tenantId: string): void {
  if (Array.isArray(args.data)) {
    (args.data as Record<string, unknown>[]).forEach(
      (d) => (d.tenantId = tenantId),
    );
  } else if (args.data) {
    const data = args.data as Record<string, unknown>;
    data.tenantId = tenantId;
  }
}

function injectTenantIntoWhere(args: DynamicArgs, tenantId: string): void {
  const where = (args.where as Record<string, unknown>) || {};
  where.tenantId = tenantId;
  args.where = where;
}

function injectTenantIntoUpsert(args: DynamicArgs, tenantId: string): void {
  injectTenantIntoWhere(args, tenantId);
  if (args.create) {
    const create = args.create as Record<string, unknown>;
    create.tenantId = tenantId;
  }
}

function rewriteUniqueQueries(params: PrismaMiddlewareParams): void {
  const { operation } = params;
  if (operation === "findUnique" || operation === "findUniqueOrThrow") {
    params.opToRun =
      operation === "findUnique" ? "findFirst" : "findFirstOrThrow";
    params.operationWasRewritten = true;
  }
}

export const tenantMiddleware: PrismaMiddleware = async (params, next) => {
  const { model, operation, args, context } = params;
  const { tenantId, tenantModels } = context;

  if (!tenantId || !tenantModels.includes(model)) {
    return next();
  }

  rewriteUniqueQueries(params);

  if (WHERE_OPERATIONS.has(operation)) {
    injectTenantIntoWhere(args, tenantId);
  } else {
    switch (operation) {
      case "create":
        injectTenantIntoData(args, tenantId);
        break;
      case "createMany":
      case "createManyAndReturn":
        injectTenantIntoCreateMany(args, tenantId);
        break;
      case "upsert":
        injectTenantIntoUpsert(args, tenantId);
        break;
    }
  }

  return next();
};
