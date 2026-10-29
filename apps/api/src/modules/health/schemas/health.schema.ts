import { z } from "zod";

/**
 * Health check querystring schema.
 * Supports ?fresh=true, ?fresh=1, etc. to bypass the internal 1-second cache.
 */
export const healthQuerySchema = z.object({
  fresh: z
    .string()
    .optional()
    .describe("Bypass cached health status and perform live dependency checks"),
});

export type HealthQuery = z.infer<typeof healthQuerySchema>;

/**
 * Individual subsystem health status schema.
 */
export const serviceHealthStatusSchema = z.object({
  status: z.enum(["healthy", "degraded", "unhealthy"]),
  latencyMs: z.number().optional(),
  message: z.string().optional(),
  details: z.record(z.unknown()).optional(),
});

export type ServiceHealthStatusDto = z.infer<typeof serviceHealthStatusSchema>;

/**
 * Full comprehensive health check response schema (GET /health and GET /health/ready).
 */
export const healthCheckResponseSchema = z.object({
  status: z.enum(["ok", "degraded", "unhealthy"]),
  timestamp: z.string(),
  uptime: z.number(),
  version: z.string(),
  environment: z.string(),
  nodeVersion: z.string(),
  commitSha: z.string().optional(),
  db: z.enum(["ok", "error"]),
  redis: z.enum(["ok", "error"]),
  services: z.object({
    database: serviceHealthStatusSchema,
    redis: serviceHealthStatusSchema,
    queues: serviceHealthStatusSchema,
    worker: serviceHealthStatusSchema,
  }),
});

export type HealthCheckResponseDto = z.infer<typeof healthCheckResponseSchema>;

/**
 * Lightweight liveness probe response schema (GET /health/live).
 * Kept minimal to avoid leaking internal server timing information.
 */
export const livenessResponseSchema = z.object({
  status: z.literal("ok"),
});

export type LivenessResponseDto = z.infer<typeof livenessResponseSchema>;
