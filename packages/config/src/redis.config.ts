import { serverConfig, redisConfig } from "./env.js";

export interface RedisRetryStrategy {
  (times: number): number | null;
}

export interface RedisClientOptionsConfig {
  maxRetriesPerRequest: null;
  enableReadyCheck: boolean;
  lazyConnect: boolean;
  retryStrategy: RedisRetryStrategy;
}

/**
 * Returns standard Redis connection options for production, dev, and test environments.
 * - In test environments, lazyConnect is enabled and retryStrategy returns null to prevent hanging.
 * - In dev/prod environments, exponential backoff (times * 500ms, capped at 5000ms) is applied.
 */
export function getRedisClientOptions(options?: {
  isTestEnv?: boolean;
}): RedisClientOptionsConfig {
  const isTest =
    options?.isTestEnv ??
    (serverConfig.isTest || process.env.VITEST === "true");

  return {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: isTest,
    retryStrategy(times: number) {
      if (isTest) {
        return null;
      }
      return Math.min(times * 500, 5000);
    },
  };
}

export interface RedisClientEventEmitterLike {
  on(event: "error", listener: (err: Error & { code?: string }) => void): this;
  on(event: "connect", listener: () => void): this;
}

export interface RedisLoggerLike {
  info(msg: string): void;
  warn(obj: unknown, msg: string): void;
  error(obj: unknown, msg: string): void;
}

/**
 * Attaches production connection lifecycle event handlers (error suppression and connect logging).
 */
export function attachRedisLogging(
  client: RedisClientEventEmitterLike,
  logger: RedisLoggerLike,
  servicePrefix = "Redis",
  isTestEnv?: boolean,
): void {
  const isTest =
    isTestEnv ?? (serverConfig.isTest || process.env.VITEST === "true");
  let hasLoggedConnectionError = false;

  client.on("error", (err: Error & { code?: string }) => {
    if (err.code === "ECONNREFUSED") {
      if (!hasLoggedConnectionError && !isTest) {
        logger.warn(
          { redisUrl: redisConfig.url },
          `[${servicePrefix}] Connection refused. Ensure Redis container is running. Retrying in background...`,
        );
        hasLoggedConnectionError = true;
      }
    } else {
      logger.error({ err: err.message }, `[${servicePrefix}] Client error`);
    }
  });

  client.on("connect", () => {
    hasLoggedConnectionError = false;
    logger.info(`[${servicePrefix}] Connected successfully.`);
  });
}

/**
 * Attaches error logging for BullMQ dedicated subscriber/worker connections.
 */
export function attachBullMQRedisLogging(
  client: Pick<RedisClientEventEmitterLike, "on">,
  logger: RedisLoggerLike,
  servicePrefix = "BullMQ Redis",
): void {
  client.on("error", (err: Error & { code?: string }) => {
    if (err.code !== "ECONNREFUSED") {
      logger.error({ err: err.message }, `[${servicePrefix}] Client error`);
    }
  });
}
