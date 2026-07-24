import type { PrismaMiddleware } from "./middleware.types.js";

export const telemetryMiddleware: PrismaMiddleware = async (params, next) => {
  const { model, operation, context } = params;
  const { telemetry, dbLogger } = context;

  const startTime = Date.now();
  const result = await next();
  const duration = Date.now() - startTime;

  if (telemetry && model && operation) {
    telemetry.queryCount++;

    if (duration > 200) {
      telemetry.slowQueries++;
      dbLogger.warn(`[Slow Query] ${model}.${operation} took ${duration}ms`);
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

  return result;
};
