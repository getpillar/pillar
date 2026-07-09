import { z } from "zod";

// Zod Schema (single source of truth)

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default("0.0.0.0"),
  CORS_ORIGIN: z
    .string()
    .default("http://localhost:3000")
    .transform((val) => val.split(",").map((s) => s.trim())),
  JWT_SECRET: z.string().min(1, "JWT_SECRET is required"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default("7d"),
  MAX_BODY_SIZE: z.coerce.number().default(5242880), // 5MB
  DATABASE_URL: z
    .string()
    .url()
    .refine(
      (val) => val !== undefined || process.env.NODE_ENV !== "production",
      "DATABASE_URL is required in production",
    )
    .optional(),
  REDIS_URL: z
    .string()
    .refine(
      (val) => val !== undefined || process.env.NODE_ENV !== "production",
      "REDIS_URL is required in production",
    )
    .default("redis://localhost:6379"),
  FRONTEND_URL: z.string().default("http://localhost:3000"),
  SENTRY_DSN: z.string().optional(),
  ENCRYPTION_KEY: z.string().optional(),
  ERP_WEBHOOK_SECRET: z.string().optional(),
});

// Parse & Validate

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error("Invalid environment variables:", _env.error.format());
  throw new Error("Invalid environment variables");
}

const parsed = _env.data;

//  Domain-Specific Configs

/** Server runtime settings: port, host, CORS, body limits, frontend URL */
export const serverConfig = Object.freeze({
  nodeEnv: parsed.NODE_ENV,
  port: parsed.PORT,
  host: parsed.HOST,
  corsOrigin: parsed.CORS_ORIGIN,
  maxBodySize: parsed.MAX_BODY_SIZE,
  frontendUrl: parsed.FRONTEND_URL,
  isDev: parsed.NODE_ENV === "development",
  isProd: parsed.NODE_ENV === "production",
  isTest: parsed.NODE_ENV === "test",
});

/** Auth & JWT settings */
export const authConfig = Object.freeze({
  jwtSecret: parsed.JWT_SECRET,
  jwtExpiresIn: parsed.JWT_EXPIRES_IN,
  refreshTokenExpiresIn: parsed.REFRESH_TOKEN_EXPIRES_IN,
});

/** Database connection */
export const dbConfig = Object.freeze({
  url: parsed.DATABASE_URL,
});

/** Redis connection */
export const redisConfig = Object.freeze({
  url: parsed.REDIS_URL,
});

/** Monitoring & observability */
export const monitoringConfig = Object.freeze({
  sentryDsn: parsed.SENTRY_DSN,
});

/** Security: encryption, webhook verification */
export const securityConfig = Object.freeze({
  encryptionKey: parsed.ENCRYPTION_KEY,
  erpWebhookSecret: parsed.ERP_WEBHOOK_SECRET,
});

//  Backwards-Compatible Export
// Kept so existing `import { env } from "@pillar/config"` still works.
// New code should prefer domain-specific imports above.

/** @deprecated Use domain-specific configs (serverConfig, authConfig, etc.) */
export const env = Object.freeze(parsed);
