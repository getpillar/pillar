import type {
  PrismaMiddleware,
  PrismaMiddlewareParams,
  DynamicArgs,
} from "./middleware.types.js";

const READ_OPERATIONS = new Set([
  "findMany",
  "findFirst",
  "count",
  "aggregate",
  "findUnique",
  "findUniqueOrThrow",
  "findFirstOrThrow",
]);

const WHERE_OPERATIONS = new Set([
  ...READ_OPERATIONS,
  "updateMany",
  "deleteMany",
  "update",
  "delete",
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
  const { tenantId, tenantModels, userId } = context;

  if (!tenantModels.includes(model)) {
    return next();
  }

  // If a query targets a tenant-scoped model in an authenticated context where tenantId is missing,
  // fail closed with an explicit error to prevent cross-tenant data leakage.
  if (!tenantId) {
    if (userId) {
      const whereObj =
        args.where && typeof args.where === "object"
          ? (args.where as Record<string, unknown>)
          : undefined;
      const compositeWhere =
        whereObj &&
        "tenantId_userId" in whereObj &&
        whereObj.tenantId_userId &&
        typeof whereObj.tenantId_userId === "object"
          ? (whereObj.tenantId_userId as Record<string, unknown>)
          : undefined;

      // Allow authenticated users to query their own TenantMembership records
      // prior to tenant selection (list by userId or read lookup by composite tenantId_userId).
      const isCrossTenantMembershipQuery =
        model === "TenantMembership" &&
        whereObj !== undefined &&
        (("userId" in whereObj && !("tenantId" in whereObj)) ||
          (READ_OPERATIONS.has(operation) &&
            compositeWhere !== undefined &&
            compositeWhere.userId === userId));

      if (!isCrossTenantMembershipQuery) {
        throw new Error(
          `Tenant context violation: Query targeting tenant-scoped model "${model}" executed in an authenticated context without tenantId.`,
        );
      }
    }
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
