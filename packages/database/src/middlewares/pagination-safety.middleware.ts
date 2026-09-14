import type { PrismaMiddleware } from "./middleware.types.js";

/**
 * Default safety-net maximum limit applied to findMany queries that lack an explicit take limit.
 * Prevents memory exhaustion and unindexed full-table scans.
 */
export const DEFAULT_MAX_FIND_MANY_TAKE = 500;

export const paginationSafetyMiddleware: PrismaMiddleware = async (
  params,
  next,
) => {
  const { operation, args } = params;

  if (operation === "findMany") {
    // If no explicit take limit is set, apply the production safety net limit
    if (args.take === undefined || args.take === null) {
      args.take = DEFAULT_MAX_FIND_MANY_TAKE;
    }
  }

  return next();
};
