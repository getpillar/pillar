import crypto from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";

// Zod Schema (single source of truth)

function parseBooleanEnv(defaultValue: boolean) {
  return z.preprocess((val) => {
    if (typeof val !== "string") return val;
    const normalized = val.trim().toLowerCase();
    if (normalized === "") return undefined;
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
    return val;
  }, z.boolean().default(defaultValue));
}

function emptyStringToUndefined<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    schema,
  );
}

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "staging", "production"])
      .default("development"),
    PORT: z.coerce.number().default(4000),
    HOST: z.string().default("0.0.0.0"),
    TRUSTED_PROXIES: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    CORS_ORIGIN: z
      .string()
      .default("http://localhost:3000")
      .transform((val) => val.split(",").map((s) => s.trim())),
    JWT_SECRET: z.string().min(1, "JWT_SECRET is required"),
    COOKIE_SECRET: z
      .string()
      .min(1, "COOKIE_SECRET cannot be empty")
      .optional(),
    JWT_EXPIRES_IN: z.string().default("15m"),
    REFRESH_TOKEN_EXPIRES_IN: z.string().default("7d"),
    MAX_BODY_SIZE: z.coerce.number().default(5242880), // 5MB
    DATABASE_URL: z.string().url().optional(),
    DIRECT_DATABASE_URL: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().url().optional(),
    ),
    DB_POOL_SIZE: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.coerce.number().int().min(1).max(100).optional(),
    ),
    DB_POOL_TIMEOUT: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.coerce.number().int().min(1).max(120).optional(),
    ),
    DB_PGBOUNCER_MODE: z.preprocess((val) => {
      if (typeof val !== "string") return val;
      const normalized = val.trim().toLowerCase();
      if (normalized === "") return undefined;
      if (normalized === "true" || normalized === "1") return true;
      if (normalized === "false" || normalized === "0") return false;
      return val;
    }, z.boolean().optional()),
    REDIS_URL: z.string().default("redis://localhost:6379"),
    FRONTEND_URL: z.string().default("http://localhost:3000"),
    SENTRY_DSN: z.string().optional(),
    SENTRY_TRACES_SAMPLE_RATE: emptyStringToUndefined(
      z.coerce.number().min(0).max(1).optional(),
    ),
    LOG_LEVEL: z
      .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
      .optional(),
    OTEL_EXPORTER_OTLP_ENDPOINT: emptyStringToUndefined(
      z
        .string()
        .url("OTEL_EXPORTER_OTLP_ENDPOINT must be a valid URL")
        .refine(
          (url) => url.startsWith("http://") || url.startsWith("https://"),
          "OTEL_EXPORTER_OTLP_ENDPOINT must use http:// or https://",
        )
        .transform((url) => url.replace(/\/+$/, ""))
        .optional(),
    ),
    OTEL_EXPORTER_OTLP_HEADERS: emptyStringToUndefined(z.string().optional()),
    OTEL_SERVICE_NAME: emptyStringToUndefined(z.string().min(1).optional()),
    OTEL_TRACES_SAMPLER_ARG: emptyStringToUndefined(
      z.coerce.number().min(0).max(1).default(1),
    ),
    METRICS_AUTH_TOKEN: emptyStringToUndefined(z.string().min(16).optional()),
    ENCRYPTION_KEY: z
      .string()
      .regex(
        /^[0-9a-fA-F]{64}$/,
        "ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes)",
      )
      .optional(),
    CRYPTO_KEY_VERSION: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z
        .string()
        .regex(
          /^v\d+$/,
          "CRYPTO_KEY_VERSION must follow version format like v1, v2",
        )
        .default("v1"),
    ),
    ENCRYPTION_KEYS_PREVIOUS: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z
        .string()
        .refine(
          (raw) =>
            raw
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
              .every((entry) => /^v\d+:[0-9a-fA-F]{64}$/.test(entry)),
          "ENCRYPTION_KEYS_PREVIOUS must be comma-separated <version>:<64-hex> entries (e.g. v1:<64hex>)",
        )
        .optional(),
    ),
    ERP_WEBHOOK_SECRET: z.string().optional(),

    // Audit WORM Archival Configuration [SEC-09]
    AUDIT_WORM_ENABLED: z.preprocess((val) => {
      if (typeof val !== "string") return val;
      const normalized = val.trim().toLowerCase();
      if (normalized === "") return undefined;
      if (normalized === "true" || normalized === "1") return true;
      if (normalized === "false" || normalized === "0") return false;
      return val;
    }, z.boolean().default(false)),
    AUDIT_WORM_LOCK_MODE: z
      .enum(["GOVERNANCE", "COMPLIANCE"])
      .default("GOVERNANCE"),
    AUDIT_WORM_RETENTION_DAYS: z.coerce
      .number()
      .int()
      .min(30)
      .max(3650)
      .default(2555), // 7 years financial retention

    // Email Configuration (SMTP / Nodemailer / Transactional HTTP APIs) [REL-04]
    EMAIL_PROVIDER: z.enum(["smtp", "resend"]).default("smtp"),
    SMTP_HOST: emptyStringToUndefined(z.string().optional()),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: emptyStringToUndefined(z.string().optional()),
    SMTP_PASS: emptyStringToUndefined(z.string().optional()),
    SMTP_SECURE: parseBooleanEnv(false),
    SMTP_REQUIRE_TLS: parseBooleanEnv(true),
    SMTP_POOL: parseBooleanEnv(true),
    SMTP_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(50).default(5),
    RESEND_API_KEY: emptyStringToUndefined(z.string().optional()),
    EMAIL_FROM: z.string().default("notifications@pillar.build"),
    EMAIL_WEBHOOK_SECRET: emptyStringToUndefined(z.string().optional()),
    EMAIL_SUPPRESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .default(90 * 24 * 3600),

    // Database Backup & S3 Archival Configuration (Track 1.1)
    BACKUP_S3_BUCKET: z.string().optional(),
    BACKUP_AWS_ACCESS_KEY_ID: z.string().optional(),
    BACKUP_AWS_SECRET_ACCESS_KEY: z.string().optional(),
    BACKUP_ENCRYPTION_KEY: z.string().optional(),
    BACKUP_SCHEDULE: z.string().default("@daily"),
    BACKUP_KEEP_DAYS: z.coerce.number().default(14),
    BACKUP_KEEP_WEEKS: z.coerce.number().default(8),
    BACKUP_KEEP_MONTHS: z.coerce.number().default(6),
    AWS_S3_ENDPOINT: z.string().optional(),
    AWS_REGION: z.string().default("us-east-1"),
    BACKUP_DR_S3_BUCKET: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    BACKUP_DR_AWS_REGION: z.string().default("us-west-2"),
    WAL_ARCHIVE_SYNC_INTERVAL_SECONDS: z.coerce
      .number()
      .int()
      .min(10)
      .max(300)
      .default(60),
    WAL_LOCAL_RETENTION_MINUTES: z.coerce.number().int().min(60).default(1440),

    // Background Worker & Dead-Letter Queue (DLQ) Configuration [REL-03]
    WORKER_HEALTH_PORT: z.coerce.number().int().min(0).max(65535).default(4001),
    AI_WORKER_HEALTH_PORT: z.coerce
      .number()
      .int()
      .min(0)
      .max(65535)
      .default(4101),
    WORKER_HEARTBEAT_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(300000)
      .default(30000),
    WORKER_HEARTBEAT_TTL_SECONDS: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.coerce.number().int().min(5).max(900).optional(),
    ),
    DLQ_ALERT_WEBHOOK_URL: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z
        .string()
        .url("DLQ_ALERT_WEBHOOK_URL must be a valid URL")
        .refine(
          (url) => url.startsWith("http://") || url.startsWith("https://"),
          "DLQ_ALERT_WEBHOOK_URL must use http:// or https://",
        )
        .optional(),
    ),
    DLQ_MAX_ALERTS: z.coerce.number().int().min(10).max(5000).default(500),

    // PillarAI Configuration
    PILLAR_AI_ENABLED: z.coerce.boolean().default(false),
    PILLAR_AI_LLM_PROVIDER: z
      .enum(["google", "openai", "anthropic"])
      .default("google"),
    PILLAR_AI_API_KEY: z.string().optional(),
    PILLAR_AI_MODEL: z.string().default("gemini-2.5-flash"),
    PILLAR_AI_EMBEDDING_MODEL: z.string().default("text-embedding-004"),
    PILLAR_AI_EMBEDDING_DIMENSION: z.coerce.number().default(768),
    PILLAR_AI_MAX_TOKENS: z.coerce.number().default(4096),
    PILLAR_AI_TEMPERATURE: z.coerce.number().default(0.1),
    PILLAR_AI_WORKER_CONCURRENCY: z.coerce.number().default(3),
    PILLAR_AI_PORT: z.coerce.number().default(4100),
    PILLAR_AI_URL: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z
        .string()
        .url("PILLAR_AI_URL must be a valid URL")
        .refine(
          (url) => url.startsWith("http://") || url.startsWith("https://"),
          "PILLAR_AI_URL must use http:// or https://",
        )
        .transform((url) => url.replace(/\/+$/, ""))
        .optional(),
    ),
    PILLAR_AI_MAX_CONCURRENT_PER_TENANT: z.coerce.number().default(5),
    PILLAR_AI_SERVICE_KEY: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),

    // Stripe Billing & Subscriptions
    BILLING_ENABLED: parseBooleanEnv(false),
    STRIPE_SECRET_KEY: emptyStringToUndefined(z.string().optional()),
    STRIPE_WEBHOOK_SECRET: emptyStringToUndefined(z.string().optional()),
    STRIPE_PRO_PRICE_ID: emptyStringToUndefined(z.string().optional()),
    STRIPE_ENTERPRISE_PRICE_ID: emptyStringToUndefined(z.string().optional()),

    // Storage Security, Durability & Malware Scanning [SEC-04 / REL-02]
    STORAGE_DRIVER: z.enum(["auto", "s3", "local"]).default("auto"),
    S3_BUCKET: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    AWS_S3_BUCKET: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    S3_REGION: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    S3_ENDPOINT: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().url("S3_ENDPOINT must be a valid URL").optional(),
    ),
    S3_FORCE_PATH_STYLE: z.preprocess((val) => {
      if (typeof val !== "string") return val;
      const normalized = val.trim().toLowerCase();
      if (normalized === "") return undefined;
      if (normalized === "true" || normalized === "1") return true;
      if (normalized === "false" || normalized === "0") return false;
      return val;
    }, z.boolean().default(false)),
    S3_ACCESS_KEY_ID: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    AWS_ACCESS_KEY_ID: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    S3_SECRET_ACCESS_KEY: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    AWS_SECRET_ACCESS_KEY: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    S3_SSE_MODE: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.enum(["AES256", "aws:kms"]).optional(),
    ),
    S3_KMS_KEY_ID: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    UPLOADS_DIR: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    STORAGE_SIGNING_SECRET: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    MAX_STORAGE_MB: z.coerce.number().int().positive().default(10240),
    CLAMAV_HOST: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().optional(),
    ),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    MALWARE_SCAN_FAIL_CLOSED: z.preprocess((val) => {
      if (typeof val !== "string") return val;
      const normalized = val.trim().toLowerCase();
      if (normalized === "") return undefined;
      if (normalized === "true" || normalized === "1") return true;
      if (normalized === "false" || normalized === "0") return false;
      return val;
    }, z.boolean().default(false)),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" || data.NODE_ENV === "staging") {
      if (!data.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["DATABASE_URL"],
          message: "DATABASE_URL is required in production and staging",
        });
      }
      if (!data.REDIS_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["REDIS_URL"],
          message: "REDIS_URL is required in production and staging",
        });
      }
      if (!data.JWT_SECRET || data.JWT_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_SECRET"],
          message:
            "JWT_SECRET must be at least 32 characters in production and staging",
        });
      } else {
        const INSECURE_JWT_PATTERNS = [
          "change-in-production",
          "development-secret",
          "your-super-secret",
          "your-jwt-secret",
          "changeme",
          "placeholder",
          "default-secret",
        ];
        const lowerSecret = data.JWT_SECRET.toLowerCase();
        if (
          INSECURE_JWT_PATTERNS.some((pattern) =>
            lowerSecret.includes(pattern),
          ) ||
          /^(.)\1+$/.test(data.JWT_SECRET)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["JWT_SECRET"],
            message:
              "JWT_SECRET must be a cryptographically secure key and cannot use placeholder, default, or repeating values in production and staging",
          });
        }
      }
      if (!data.ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ENCRYPTION_KEY"],
          message: "ENCRYPTION_KEY is required in production and staging",
        });
      } else if (
        data.ENCRYPTION_KEY ===
          "0000000000000000000000000000000000000000000000000000000000000000" ||
        /^([0-9a-fA-F])\1{63}$/.test(data.ENCRYPTION_KEY)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ENCRYPTION_KEY"],
          message:
            "ENCRYPTION_KEY must be a cryptographically secure key and cannot be an all-zeros or repeating placeholder in production and staging",
        });
      }
      if (!data.COOKIE_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["COOKIE_SECRET"],
          message: "COOKIE_SECRET is required in production and staging",
        });
      } else if (data.COOKIE_SECRET === data.JWT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["COOKIE_SECRET"],
          message: "COOKIE_SECRET must not reuse JWT_SECRET",
        });
      } else if (data.COOKIE_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["COOKIE_SECRET"],
          message:
            "COOKIE_SECRET must be at least 32 characters in production and staging",
        });
      }
      if (data.PILLAR_AI_ENABLED && !data.PILLAR_AI_SERVICE_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["PILLAR_AI_SERVICE_KEY"],
          message:
            "PILLAR_AI_SERVICE_KEY is required in production and staging when PILLAR_AI_ENABLED is true",
        });
      }
      if (data.PILLAR_AI_SERVICE_KEY) {
        const lowerServiceKey = data.PILLAR_AI_SERVICE_KEY.toLowerCase();
        const INSECURE_SERVICE_KEY_PATTERNS = [
          "change-in-production",
          "development-secret",
          "your-super-secret",
          "changeme",
          "placeholder",
          "default-secret",
        ];
        if (data.PILLAR_AI_SERVICE_KEY === data.JWT_SECRET) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["PILLAR_AI_SERVICE_KEY"],
            message: "PILLAR_AI_SERVICE_KEY must not reuse JWT_SECRET",
          });
        } else if (
          data.PILLAR_AI_SERVICE_KEY ===
          deriveLegacyPillarAIServiceKey(data.JWT_SECRET)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["PILLAR_AI_SERVICE_KEY"],
            message:
              "PILLAR_AI_SERVICE_KEY must not use a deterministic key derived from JWT_SECRET",
          });
        } else if (data.PILLAR_AI_SERVICE_KEY.length < 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["PILLAR_AI_SERVICE_KEY"],
            message:
              "PILLAR_AI_SERVICE_KEY must be at least 32 characters in production and staging",
          });
        } else if (
          INSECURE_SERVICE_KEY_PATTERNS.some((pattern) =>
            lowerServiceKey.includes(pattern),
          ) ||
          /^(.)\1+$/.test(data.PILLAR_AI_SERVICE_KEY)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["PILLAR_AI_SERVICE_KEY"],
            message:
              "PILLAR_AI_SERVICE_KEY must be a cryptographically secure key and cannot use placeholder, default, or repeating values in production and staging",
          });
        }
      }
      if (data.STORAGE_SIGNING_SECRET) {
        if (data.STORAGE_SIGNING_SECRET.length < 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["STORAGE_SIGNING_SECRET"],
            message:
              "STORAGE_SIGNING_SECRET must be at least 32 characters in production and staging",
          });
        } else if (data.STORAGE_SIGNING_SECRET === data.JWT_SECRET) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["STORAGE_SIGNING_SECRET"],
            message: "STORAGE_SIGNING_SECRET must not reuse JWT_SECRET",
          });
        }
      }

      // Database Backup & S3 Archival Enforcement (Track 1.1 / REL-01)
      if (data.BACKUP_S3_BUCKET || data.BACKUP_DR_S3_BUCKET) {
        if (!data.BACKUP_AWS_ACCESS_KEY_ID) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["BACKUP_AWS_ACCESS_KEY_ID"],
            message:
              "BACKUP_AWS_ACCESS_KEY_ID is required when BACKUP_S3_BUCKET is configured",
          });
        }
        if (!data.BACKUP_AWS_SECRET_ACCESS_KEY) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["BACKUP_AWS_SECRET_ACCESS_KEY"],
            message:
              "BACKUP_AWS_SECRET_ACCESS_KEY is required when BACKUP_S3_BUCKET is configured",
          });
        }
        if (!data.BACKUP_ENCRYPTION_KEY) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["BACKUP_ENCRYPTION_KEY"],
            message:
              "BACKUP_ENCRYPTION_KEY is required in production and staging when BACKUP_S3_BUCKET is configured to ensure off-box backups are encrypted",
          });
        }
      }

      if (data.BACKUP_ENCRYPTION_KEY) {
        if (data.BACKUP_ENCRYPTION_KEY.length < 16) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["BACKUP_ENCRYPTION_KEY"],
            message:
              "BACKUP_ENCRYPTION_KEY must be at least 16 characters in production and staging",
          });
        } else {
          const INSECURE_BACKUP_PATTERNS = [
            "change-in-production",
            "backup-secret",
            "changeme",
            "placeholder",
            "default-secret",
          ];
          const lowerKey = data.BACKUP_ENCRYPTION_KEY.toLowerCase();
          if (
            INSECURE_BACKUP_PATTERNS.some((pattern) =>
              lowerKey.includes(pattern),
            ) ||
            /^(.)\1+$/.test(data.BACKUP_ENCRYPTION_KEY)
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["BACKUP_ENCRYPTION_KEY"],
              message:
                "BACKUP_ENCRYPTION_KEY cannot use placeholder, default, or repeating values in production and staging",
            });
          }
        }
      }

      // Durable Object Storage Enforcement [REL-02]
      if (data.STORAGE_DRIVER === "local") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["STORAGE_DRIVER"],
          message:
            "STORAGE_DRIVER cannot be 'local' in production or staging; durable object storage (s3) is required",
        });
      }

      const resolvedS3Bucket = data.S3_BUCKET || data.AWS_S3_BUCKET;
      if (
        (data.NODE_ENV === "production" || data.STORAGE_DRIVER === "s3") &&
        !resolvedS3Bucket
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["S3_BUCKET"],
          message:
            "S3_BUCKET (or AWS_S3_BUCKET) is required in production and whenever STORAGE_DRIVER=s3 to prevent volatile container disk loss",
        });
      }

      const resolvedS3AccessKey =
        data.S3_ACCESS_KEY_ID || data.AWS_ACCESS_KEY_ID;
      const resolvedS3SecretKey =
        data.S3_SECRET_ACCESS_KEY || data.AWS_SECRET_ACCESS_KEY;
      if (
        (resolvedS3AccessKey && !resolvedS3SecretKey) ||
        (!resolvedS3AccessKey && resolvedS3SecretKey)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [
            resolvedS3AccessKey ? "S3_SECRET_ACCESS_KEY" : "S3_ACCESS_KEY_ID",
          ],
          message:
            "Both S3 access key ID and secret access key must be provided together when using static S3 credentials",
        });
      }

      // Stripe Billing & Webhook Secret Enforcement (INV-01 / Track 2.2)
      const isStripeActive = Boolean(
        data.BILLING_ENABLED ||
        data.STRIPE_SECRET_KEY ||
        data.STRIPE_WEBHOOK_SECRET,
      );
      if (isStripeActive) {
        const INSECURE_STRIPE_PATTERNS = [
          "placeholder",
          "change-in-production",
          "changeme",
          "default-secret",
          "mock",
        ];

        if (!data.STRIPE_SECRET_KEY) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["STRIPE_SECRET_KEY"],
            message:
              "STRIPE_SECRET_KEY is required in production and staging when billing is enabled",
          });
        } else {
          const lowerKey = data.STRIPE_SECRET_KEY.toLowerCase();
          if (
            !data.STRIPE_SECRET_KEY.startsWith("sk_") ||
            INSECURE_STRIPE_PATTERNS.some((pattern) =>
              lowerKey.includes(pattern),
            ) ||
            /^(.)\1+$/.test(data.STRIPE_SECRET_KEY)
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["STRIPE_SECRET_KEY"],
              message:
                "STRIPE_SECRET_KEY must be a valid non-placeholder Stripe secret key (sk_*) in production and staging",
            });
          }
        }

        if (!data.STRIPE_WEBHOOK_SECRET) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["STRIPE_WEBHOOK_SECRET"],
            message:
              "STRIPE_WEBHOOK_SECRET is required in production and staging when Stripe is enabled",
          });
        } else {
          const lowerSecret = data.STRIPE_WEBHOOK_SECRET.toLowerCase();
          if (
            INSECURE_STRIPE_PATTERNS.some((pattern) =>
              lowerSecret.includes(pattern),
            ) ||
            /^(.)\1+$/.test(data.STRIPE_WEBHOOK_SECRET)
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["STRIPE_WEBHOOK_SECRET"],
              message:
                "STRIPE_WEBHOOK_SECRET cannot use placeholder or default values in production and staging",
            });
          }
        }
      }
    }
  });

/**
 * Validates a dictionary against the environment schema.
 */
export function validateEnv(rawEnv: Record<string, unknown> = process.env) {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    console.error("Invalid environment variables:", result.error.format());
    throw new Error("Invalid environment variables");
  }
  return result.data;
}

// Parse & Validate

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error("Invalid environment variables:", _env.error.format());
  throw new Error("Invalid environment variables");
}

const parsed = _env.data;

//  Domain-Specific Configs

export const DEFAULT_TRUSTED_PROXIES: readonly string[] = Object.freeze([
  "127.0.0.1/32",
  "::1/128",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "fc00::/7",
]);

const PROXY_ADDR_KEYWORDS = new Set(["loopback", "linklocal", "uniquelocal"]);

function isValidProxyEntry(entry: string): boolean {
  if (PROXY_ADDR_KEYWORDS.has(entry.toLowerCase())) {
    return true;
  }
  const slashIndex = entry.indexOf("/");
  if (slashIndex === -1) {
    return isIP(entry) !== 0;
  }
  const ipPart = entry.slice(0, slashIndex);
  const prefixPart = entry.slice(slashIndex + 1);
  if (!/^\d+$/.test(prefixPart)) {
    return false;
  }
  const ipVersion = isIP(ipPart);
  const prefix = Number(prefixPart);
  if (ipVersion === 4) {
    return prefix >= 0 && prefix <= 32;
  }
  if (ipVersion === 6) {
    return prefix >= 0 && prefix <= 128;
  }
  return false;
}

/**
 * Resolves explicit trusted reverse-proxy IPs/CIDRs for Fastify `trustProxy`.
 * Never returns blind `true` so untrusted direct clients cannot spoof `X-Forwarded-For`.
 * Defaults to loopback and RFC1918/ULA private ranges (Docker/Caddy/AWS VPC/ALB).
 */
export function resolveTrustedProxies(
  rawTrustedProxies?: string,
): string[] | false {
  if (!rawTrustedProxies || rawTrustedProxies.trim() === "") {
    return [...DEFAULT_TRUSTED_PROXIES];
  }

  const normalized = rawTrustedProxies.trim().toLowerCase();
  if (normalized === "false" || normalized === "none" || normalized === "off") {
    return false;
  }

  const entries = rawTrustedProxies
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) {
    return [...DEFAULT_TRUSTED_PROXIES];
  }

  const invalidEntries = entries.filter((entry) => !isValidProxyEntry(entry));
  if (invalidEntries.length > 0) {
    throw new Error(
      `Invalid TRUSTED_PROXIES entry: ${invalidEntries.join(", ")}. Expected IP, CIDR, proxy-addr keyword, or "false".`,
    );
  }

  return entries;
}

/** Server runtime settings: port, host, CORS, body limits, frontend URL */
export const serverConfig = Object.freeze({
  nodeEnv: parsed.NODE_ENV,
  port: parsed.PORT,
  host: parsed.HOST,
  corsOrigin: parsed.CORS_ORIGIN,
  maxBodySize: parsed.MAX_BODY_SIZE,
  frontendUrl: parsed.FRONTEND_URL,
  trustedProxies: resolveTrustedProxies(parsed.TRUSTED_PROXIES),
  isDev: parsed.NODE_ENV === "development",
  isProd: parsed.NODE_ENV === "production",
  isStaging: parsed.NODE_ENV === "staging",
  isTest: parsed.NODE_ENV === "test",
});

/** Auth & JWT settings */
export const authConfig = Object.freeze({
  jwtSecret: parsed.JWT_SECRET,
  cookieSecret: parsed.COOKIE_SECRET || parsed.JWT_SECRET,
  jwtExpiresIn: parsed.JWT_EXPIRES_IN,
  refreshTokenExpiresIn: parsed.REFRESH_TOKEN_EXPIRES_IN,
});

export const DEFAULT_DB_POOL_SIZE = 15;
export const DEFAULT_PGBOUNCER_POOL_SIZE = 10;
export const DEFAULT_DB_POOL_TIMEOUT_SECONDS = 10;

/**
 * Determines whether the target database URL or config uses PgBouncer transaction pooling.
 */
export function isPgBouncerDatabaseUrl(
  databaseUrl?: string,
  explicitMode?: boolean,
): boolean {
  if (typeof explicitMode === "boolean") {
    return explicitMode;
  }
  if (!databaseUrl) {
    return false;
  }
  try {
    const parsedUrl = new URL(databaseUrl);
    return (
      parsedUrl.searchParams.get("pgbouncer") === "true" ||
      parsedUrl.port === "6432" ||
      parsedUrl.hostname.toLowerCase().includes("pgbouncer")
    );
  } catch {
    return false;
  }
}

/**
 * Normalizes `DATABASE_URL` with explicit bounded connection pooling (`connection_limit`,
 * `pool_timeout`) and `pgbouncer=true` when targeting PgBouncer so horizontally scaled
 * runtimes (`api`, `worker`, `ai`, `ai-worker`) do not exhaust PostgreSQL `max_connections`.
 */
export function resolveDatabaseUrl(config: {
  DATABASE_URL?: string;
  NODE_ENV?: string;
  DB_POOL_SIZE?: number;
  DB_POOL_TIMEOUT?: number;
  DB_PGBOUNCER_MODE?: boolean;
}): string | undefined {
  if (!config.DATABASE_URL) {
    return undefined;
  }

  try {
    const parsedUrl = new URL(config.DATABASE_URL);
    const usePgBouncer = isPgBouncerDatabaseUrl(
      config.DATABASE_URL,
      config.DB_PGBOUNCER_MODE,
    );

    if (usePgBouncer) {
      parsedUrl.searchParams.set("pgbouncer", "true");
    } else if (config.DB_PGBOUNCER_MODE === false) {
      parsedUrl.searchParams.delete("pgbouncer");
    }

    const existingLimit = parsedUrl.searchParams.get("connection_limit");
    const defaultLimit = usePgBouncer
      ? DEFAULT_PGBOUNCER_POOL_SIZE
      : DEFAULT_DB_POOL_SIZE;
    if (config.DB_POOL_SIZE !== undefined) {
      parsedUrl.searchParams.set(
        "connection_limit",
        String(config.DB_POOL_SIZE),
      );
    } else if (!existingLimit || Number(existingLimit) <= 0) {
      parsedUrl.searchParams.set("connection_limit", String(defaultLimit));
    }

    const existingTimeout = parsedUrl.searchParams.get("pool_timeout");
    if (config.DB_POOL_TIMEOUT !== undefined) {
      parsedUrl.searchParams.set(
        "pool_timeout",
        String(config.DB_POOL_TIMEOUT),
      );
    } else if (!existingTimeout || Number(existingTimeout) <= 0) {
      parsedUrl.searchParams.set(
        "pool_timeout",
        String(DEFAULT_DB_POOL_TIMEOUT_SECONDS),
      );
    }

    return parsedUrl.toString();
  } catch {
    return config.DATABASE_URL;
  }
}

/** Database connection & pooling settings */
export const dbConfig = Object.freeze({
  url: resolveDatabaseUrl(parsed),
  rawUrl: parsed.DATABASE_URL,
  directUrl: parsed.DIRECT_DATABASE_URL,
  poolSize: parsed.DB_POOL_SIZE,
  poolTimeout: parsed.DB_POOL_TIMEOUT ?? DEFAULT_DB_POOL_TIMEOUT_SECONDS,
  pgbouncerEnabled: isPgBouncerDatabaseUrl(
    parsed.DATABASE_URL,
    parsed.DB_PGBOUNCER_MODE,
  ),
});

/** Redis connection */
export const redisConfig = Object.freeze({
  url: parsed.REDIS_URL,
});

/** Monitoring & observability [OBS-01] */
export const monitoringConfig = Object.freeze({
  sentryDsn: parsed.SENTRY_DSN,
  sentryTracesSampleRate: parsed.SENTRY_TRACES_SAMPLE_RATE,
  logLevel: parsed.LOG_LEVEL,
  otlpEndpoint: parsed.OTEL_EXPORTER_OTLP_ENDPOINT,
  otlpHeaders: parsed.OTEL_EXPORTER_OTLP_HEADERS,
  otelServiceName: parsed.OTEL_SERVICE_NAME,
  otelSampleRate: parsed.OTEL_TRACES_SAMPLER_ARG,
  metricsAuthToken: parsed.METRICS_AUTH_TOKEN,
});

const resolvedHeartbeatTtlSeconds =
  parsed.WORKER_HEARTBEAT_TTL_SECONDS ??
  Math.ceil((parsed.WORKER_HEARTBEAT_INTERVAL_MS * 2.5) / 1000);

/** Background worker health probes & heartbeat settings [REL-03] */
export const workerConfig = Object.freeze({
  healthPort: parsed.WORKER_HEALTH_PORT,
  aiHealthPort: parsed.AI_WORKER_HEALTH_PORT,
  heartbeatIntervalMs: parsed.WORKER_HEARTBEAT_INTERVAL_MS,
  heartbeatTtlSeconds: resolvedHeartbeatTtlSeconds,
});

/** BullMQ Dead-Letter Queue (DLQ) alerting & retention settings [REL-03] */
export const dlqConfig = Object.freeze({
  alertWebhookUrl: parsed.DLQ_ALERT_WEBHOOK_URL,
  maxAlerts: parsed.DLQ_MAX_ALERTS,
});

/**
 * Parses comma-separated `version:hexKey` entries from ENCRYPTION_KEYS_PREVIOUS.
 */
export function parsePreviousEncryptionKeys(
  raw?: string,
): Record<string, string> {
  if (!raw || raw.trim() === "") {
    return {};
  }
  const map: Record<string, string> = {};
  for (const entry of raw.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx <= 0) continue;
    const version = trimmed.slice(0, colonIdx).trim();
    const hexKey = trimmed.slice(colonIdx + 1).trim();
    if (/^v\d+$/.test(version) && /^[0-9a-fA-F]{64}$/.test(hexKey)) {
      // eslint-disable-next-line security/detect-object-injection
      map[version] = hexKey;
    }
  }
  return map;
}

/** Security: encryption, key rotation, webhook verification, cookie secret */
export const securityConfig = Object.freeze({
  encryptionKey: parsed.ENCRYPTION_KEY,
  encryptionKeyVersion: parsed.CRYPTO_KEY_VERSION,
  previousEncryptionKeys: Object.freeze(
    parsePreviousEncryptionKeys(parsed.ENCRYPTION_KEYS_PREVIOUS),
  ),
  erpWebhookSecret: parsed.ERP_WEBHOOK_SECRET,
  cookieSecret: parsed.COOKIE_SECRET || parsed.JWT_SECRET,
});

/** Audit log WORM & retention configuration [SEC-09] */
export const auditConfig = Object.freeze({
  wormEnabled: parsed.AUDIT_WORM_ENABLED,
  wormLockMode: parsed.AUDIT_WORM_LOCK_MODE,
  wormRetentionDays: parsed.AUDIT_WORM_RETENTION_DAYS,
});

/** Email & SMTP settings [REL-04] */
export const emailConfig = Object.freeze({
  provider: parsed.EMAIL_PROVIDER,
  host: parsed.SMTP_HOST,
  port: parsed.SMTP_PORT,
  user: parsed.SMTP_USER,
  pass: parsed.SMTP_PASS,
  secure: parsed.SMTP_SECURE,
  requireTls: parsed.SMTP_REQUIRE_TLS,
  pool: parsed.SMTP_POOL,
  maxConnections: parsed.SMTP_MAX_CONNECTIONS,
  resendApiKey: parsed.RESEND_API_KEY,
  from: parsed.EMAIL_FROM,
  webhookSecret: parsed.EMAIL_WEBHOOK_SECRET,
  suppressionTtlSeconds: parsed.EMAIL_SUPPRESSION_TTL_SECONDS,
  isConfigured:
    parsed.EMAIL_PROVIDER === "resend"
      ? Boolean(parsed.RESEND_API_KEY)
      : Boolean(parsed.SMTP_HOST),
});

/**
 * Resolves the PillarAI service base URL with environment-aware defaults:
 * - Explicit `PILLAR_AI_URL` takes precedence (trailing slashes stripped).
 * - In `production` / `staging`, defaults to internal Docker/orchestrator DNS `http://pillar-ai:<port>`.
 * - In `development` / `test`, defaults to local loopback `http://127.0.0.1:<port>`.
 */
export function resolvePillarAIUrl(config: {
  PILLAR_AI_URL?: string;
  PILLAR_AI_PORT: number;
  NODE_ENV: string;
}): string {
  if (config.PILLAR_AI_URL) {
    return config.PILLAR_AI_URL.replace(/\/+$/, "");
  }
  const host =
    config.NODE_ENV === "production" || config.NODE_ENV === "staging"
      ? "pillar-ai"
      : "127.0.0.1";
  return `http://${host}:${config.PILLAR_AI_PORT}`;
}

/**
 * Computes the legacy development/test HMAC-derived M2M key from JWT_SECRET.
 * Used exclusively as a local non-production fallback and for validating that
 * production/staging environments never deploy with a JWT-derived key.
 */
export function deriveLegacyPillarAIServiceKey(jwtSecret: string): string {
  return crypto
    .createHmac("sha256", jwtSecret)
    .update("pillar-ai-m2m-key")
    .digest("hex");
}

/**
 * Resolves the PillarAI internal M2M service key:
 * - In `production` / `staging`, NEVER derives a deterministic fallback from JWT_SECRET.
 *   Returns an explicit `PILLAR_AI_SERVICE_KEY` or empty string (forcing startup/config rejection when enabled).
 * - In `development` / `test`, allows an explicit key or a local HMAC fallback for developer ergonomics.
 */
export function resolvePillarAIServiceKey(config: {
  PILLAR_AI_SERVICE_KEY?: string;
  JWT_SECRET: string;
  NODE_ENV: string;
}): string {
  if (
    config.PILLAR_AI_SERVICE_KEY &&
    config.PILLAR_AI_SERVICE_KEY.trim() !== ""
  ) {
    return config.PILLAR_AI_SERVICE_KEY;
  }
  if (config.NODE_ENV === "production" || config.NODE_ENV === "staging") {
    return "";
  }
  return deriveLegacyPillarAIServiceKey(config.JWT_SECRET);
}

/** PillarAI Configuration */
export const pillarAIConfig = Object.freeze({
  enabled: parsed.PILLAR_AI_ENABLED,
  llmProvider: parsed.PILLAR_AI_LLM_PROVIDER,
  apiKey: parsed.PILLAR_AI_API_KEY,
  model: parsed.PILLAR_AI_MODEL,
  embeddingModel: parsed.PILLAR_AI_EMBEDDING_MODEL,
  embeddingDimension: parsed.PILLAR_AI_EMBEDDING_DIMENSION,
  maxTokens: parsed.PILLAR_AI_MAX_TOKENS,
  temperature: parsed.PILLAR_AI_TEMPERATURE,
  workerConcurrency: parsed.PILLAR_AI_WORKER_CONCURRENCY,
  port: parsed.PILLAR_AI_PORT,
  url: resolvePillarAIUrl(parsed),
  maxConcurrentPerTenant: parsed.PILLAR_AI_MAX_CONCURRENT_PER_TENANT,
  serviceKey: resolvePillarAIServiceKey(parsed),
});

/** Database backup & disaster recovery settings (Track 1.1) */
export const backupConfig = Object.freeze({
  s3Bucket: parsed.BACKUP_S3_BUCKET,
  accessKeyId: parsed.BACKUP_AWS_ACCESS_KEY_ID,
  secretAccessKey: parsed.BACKUP_AWS_SECRET_ACCESS_KEY,
  encryptionKey: parsed.BACKUP_ENCRYPTION_KEY,
  schedule: parsed.BACKUP_SCHEDULE,
  keepDays: parsed.BACKUP_KEEP_DAYS,
  keepWeeks: parsed.BACKUP_KEEP_WEEKS,
  keepMonths: parsed.BACKUP_KEEP_MONTHS,
  s3Endpoint: parsed.AWS_S3_ENDPOINT,
  region: parsed.AWS_REGION,
  drS3Bucket: parsed.BACKUP_DR_S3_BUCKET,
  drRegion: parsed.BACKUP_DR_AWS_REGION,
  walSyncIntervalSeconds: parsed.WAL_ARCHIVE_SYNC_INTERVAL_SECONDS,
  walLocalRetentionMinutes: parsed.WAL_LOCAL_RETENTION_MINUTES,
  isConfigured: Boolean(
    parsed.BACKUP_S3_BUCKET &&
    parsed.BACKUP_AWS_ACCESS_KEY_ID &&
    parsed.BACKUP_AWS_SECRET_ACCESS_KEY,
  ),
});

/** Stripe Billing & Subscriptions settings (INV-01 / Track 2.2) */
export const stripeConfig = Object.freeze({
  billingEnabled: parsed.BILLING_ENABLED,
  secretKey: parsed.STRIPE_SECRET_KEY,
  webhookSecret: parsed.STRIPE_WEBHOOK_SECRET,
  proPriceId: parsed.STRIPE_PRO_PRICE_ID || "price_pro_monthly",
  enterprisePriceId:
    parsed.STRIPE_ENTERPRISE_PRICE_ID || "price_enterprise_monthly",
  isConfigured: Boolean(
    parsed.STRIPE_SECRET_KEY && parsed.STRIPE_WEBHOOK_SECRET,
  ),
});

/** Storage security, quota, signing & malware scanning settings [SEC-04] */
export const storageSecurityConfig = Object.freeze({
  signingSecret:
    parsed.STORAGE_SIGNING_SECRET ||
    crypto
      .createHmac("sha256", parsed.JWT_SECRET)
      .update("pillar-storage-signing-key")
      .digest("hex"),
  maxStorageMb: parsed.MAX_STORAGE_MB,
  clamavHost: parsed.CLAMAV_HOST,
  clamavPort: parsed.CLAMAV_PORT,
  malwareScanFailClosed: parsed.MALWARE_SCAN_FAIL_CLOSED,
});

/** Durable object storage configuration [REL-02] */
export const storageConfig = Object.freeze({
  requestedDriver: parsed.STORAGE_DRIVER,
  bucket: parsed.S3_BUCKET || parsed.AWS_S3_BUCKET,
  region: parsed.S3_REGION || parsed.AWS_REGION,
  endpoint: parsed.S3_ENDPOINT,
  forcePathStyle: parsed.S3_FORCE_PATH_STYLE || Boolean(parsed.S3_ENDPOINT),
  accessKeyId: parsed.S3_ACCESS_KEY_ID || parsed.AWS_ACCESS_KEY_ID,
  secretAccessKey: parsed.S3_SECRET_ACCESS_KEY || parsed.AWS_SECRET_ACCESS_KEY,
  sseMode: parsed.S3_SSE_MODE,
  kmsKeyId: parsed.S3_KMS_KEY_ID,
  uploadsDir: parsed.UPLOADS_DIR,
  isS3Configured: Boolean(parsed.S3_BUCKET || parsed.AWS_S3_BUCKET),
});

//  Backwards-Compatible Export
// Kept so existing `import { env } from "@pillar/config"` still works.
// New code should prefer domain-specific imports above.

/** @deprecated Use domain-specific configs (serverConfig, authConfig, etc.) */
export const env = Object.freeze(parsed);
