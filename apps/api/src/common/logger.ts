import pino from "pino";
import { serverConfig, monitoringConfig } from "@pillar/config";

export type LogLevel = pino.LevelWithSilent;

const VALID_LOG_LEVELS: ReadonlySet<string> = new Set([
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
]);

/**
 * Resolves the active Pino log level based on runtime environment (OBS-1):
 * 1. Explicit `LOG_LEVEL` environment variable or `monitoringConfig.logLevel` takes highest priority.
 * 2. Test environment defaults to "silent" to keep test runner output clean.
 * 3. Production environment defaults to "warn" (quiet operation, reduces CloudWatch ingestion costs).
 * 4. Development, Staging, and fallback environments default to "info".
 */
export function resolveLogLevel(options?: {
  envLogLevel?: string;
  isTest?: boolean;
  isProd?: boolean;
}): LogLevel {
  const envLevel =
    options !== undefined
      ? options.envLogLevel
      : (process.env.LOG_LEVEL ?? monitoringConfig.logLevel);

  if (envLevel && VALID_LOG_LEVELS.has(envLevel.toLowerCase())) {
    return envLevel.toLowerCase() as LogLevel;
  }

  const testEnv = options?.isTest ?? serverConfig.isTest;
  if (testEnv) {
    return "silent";
  }

  const prodEnv = options?.isProd ?? serverConfig.isProd;
  if (prodEnv) {
    return "warn";
  }

  return "info";
}

const isDev = serverConfig.isDev;

export const logger = pino({
  level: resolveLogLevel(),
  base: {
    service: "pillar-api",
    env: serverConfig.nodeEnv,
  },
  // In development, use pino-pretty. In production, output structured JSON.
  transport: isDev
    ? {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname,env,service",
        },
      }
    : undefined,
});
