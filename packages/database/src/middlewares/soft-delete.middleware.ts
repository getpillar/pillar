import type { PrismaMiddleware } from "./middleware.types.js";

export const softDeleteMiddleware: PrismaMiddleware = async (params, next) => {
  const { model, operation, args, context } = params;
  const { softDeletableModels } = context;

  if (softDeletableModels.includes(model)) {
    if (operation === "delete") {
      params.opToRun = "update";
      params.operationWasRewritten = true;
      args.data = { deletedAt: new Date() };
    } else if (operation === "deleteMany") {
      params.opToRun = "updateMany";
      params.operationWasRewritten = true;
      const data = (args.data as Record<string, unknown>) || {};
      data.deletedAt = new Date();
      args.data = data;
    } else if (
      [
        "findMany",
        "findFirst",
        "count",
        "aggregate",
        "findFirstOrThrow",
        "findUnique",
        "findUniqueOrThrow",
        "update",
        "updateMany",
        "upsert",
      ].includes(operation)
    ) {
      if (operation === "findUnique" || operation === "findUniqueOrThrow") {
        params.opToRun =
          operation === "findUnique" ? "findFirst" : "findFirstOrThrow";
        params.operationWasRewritten = true;
      }

      const where = (args.where as Record<string, unknown>) || {};
      if (where.deletedAt === undefined) {
        where.deletedAt = null;
      }
      args.where = where;
    }
  }

  return next();
};
