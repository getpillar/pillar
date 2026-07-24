import type { PrismaMiddleware } from "./middleware.types.js";

export const cacheMiddleware: PrismaMiddleware = async (params, next) => {
  const { model, operation, context } = params;
  const { tenantId, dbEventEmitter } = context;

  const result = await next();

  const isMutation = ["create", "update", "delete"].includes(operation);

  if (isMutation && tenantId) {
    dbEventEmitter.emit("mutation", { model, operation, tenantId });
  }

  return result;
};
