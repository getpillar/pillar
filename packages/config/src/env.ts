import { z } from "zod";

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

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error("Invalid environment variables:", _env.error.format());
  throw new Error("Invalid environment variables");
}

export const env = Object.freeze(_env.data);
