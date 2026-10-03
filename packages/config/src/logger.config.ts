import { serverConfig, monitoringConfig } from "./env.js";

export type LogLevel =
  | "trace"
  | "debug"
  | "info"
  | "warn"
  | "error"
  | "fatal"
  | "silent";

export const VALID_LOG_LEVELS: ReadonlySet<string> = new Set([
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
]);

export interface ResolveLogLevelOptions {
  envLogLevel?: string;
  isTest?: boolean;
  isProd?: boolean;
}

/**
 * Resolves the active Pino log level based on runtime environment:
 * 1. Explicit `LOG_LEVEL` environment variable or `monitoringConfig.logLevel` takes highest priority.
 * 2. Test environment defaults to "silent" to keep test runner output clean.
 * 3. Production environment defaults to "warn" (quiet operation, reduces CloudWatch ingestion costs).
 * 4. Development, Staging, and fallback environments default to "info".
 */
export function resolveLogLevel(options?: ResolveLogLevelOptions): LogLevel {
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

export interface ServiceLoggerOptions {
  level: LogLevel;
  base: {
    service: string;
    env: string;
  };
  transport?: {
    target: string;
    options: {
      colorize: boolean;
      translateTime: string;
      ignore: string;
    };
  };
}

/**
 * Generates standard Pino logger options for a given service.
 * In development, configures pino-pretty. In production and test, outputs structured JSON.
 */
export function getServiceLoggerOptions(
  serviceName: string,
  overrides?: {
    level?: LogLevel;
    envLogLevel?: string;
    isTest?: boolean;
    isProd?: boolean;
  },
): ServiceLoggerOptions {
  const isDev = serverConfig.isDev;
  const level =
    overrides?.level ??
    resolveLogLevel({
      envLogLevel: overrides?.envLogLevel,
      isTest: overrides?.isTest,
      isProd: overrides?.isProd,
    });

  return {
    level,
    base: {
      service: serviceName,
      env: serverConfig.nodeEnv,
    },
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
  };
}
