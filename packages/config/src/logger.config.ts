import { serverConfig, monitoringConfig } from "./env.js";
import { getActiveTraceContext } from "./telemetry.js";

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

/**
 * Default Pino redaction paths to prevent authorization tokens, cookies,
 * API keys, passwords, and encryption secrets from leaking into logs.
 */
export const DEFAULT_LOG_REDACT_PATHS: readonly string[] = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'req.headers["x-service-key"]',
  'req.headers["x-erp-secret"]',
  'req.headers["x-webhook-secret"]',
  'res.headers["set-cookie"]',
  "headers.authorization",
  "headers.cookie",
  'headers["x-api-key"]',
  "*.password",
  "*.currentPassword",
  "*.newPassword",
  "*.token",
  "*.accessToken",
  "*.refreshToken",
  "*.secret",
  "*.apiKey",
  "*.serviceKey",
  "*.encryptionKey",
  "*.jwtSecret",
  "*.cookieSecret",
];

export interface ResolveLogLevelOptions {
  envLogLevel?: string;
  isTest?: boolean;
  isProd?: boolean;
}

/**
 * Resolves the active Pino log level based on runtime environment:
 * 1. Explicit `LOG_LEVEL` environment variable or `monitoringConfig.logLevel` takes highest priority.
 * 2. Test environment defaults to "silent" to keep test runner output clean.
 * 3. Production, Staging, Development, and fallback environments default to "info"
 *    so HTTP request completions, security audit events, and trace correlations are preserved.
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

  return "info";
}

export interface ServiceLoggerOptions {
  level: LogLevel;
  base: {
    service: string;
    env: string;
  };
  redact: {
    paths: string[];
    censor: string;
  };
  mixin: () => Record<string, unknown>;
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
 * Enforces PII/credential redaction and correlates logs with active W3C traceparent spans.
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
    redact: {
      paths: [...DEFAULT_LOG_REDACT_PATHS],
      censor: "[REDACTED]",
    },
    mixin: () => {
      const trace = getActiveTraceContext();
      if (!trace) return {};
      return {
        traceId: trace.traceId,
        spanId: trace.spanId,
        ...(trace.reqId ? { reqId: trace.reqId } : {}),
      };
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
