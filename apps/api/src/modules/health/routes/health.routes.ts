import type { FastifyPluginAsync } from "fastify";
import { healthService } from "@/modules/health/services/health.service.js";
import {
  healthQuerySchema,
  healthCheckResponseSchema,
  livenessResponseSchema,
} from "@/modules/health/schemas/health.schema.js";

const healthTags = ["System", "Health"];

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    {
      schema: {
        tags: healthTags,
        summary: "Comprehensive system health check",
        description:
          "Verifies database, Redis, and BullMQ connectivity for monitoring and load balancers",
        querystring: healthQuerySchema,
        response: {
          200: healthCheckResponseSchema,
          503: healthCheckResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = healthQuerySchema.parse(request.query ?? {});
      const skipCache = Boolean(
        query.fresh !== undefined &&
        query.fresh !== "false" &&
        query.fresh !== "0",
      );
      const { response, statusCode } = await healthService.checkHealth({
        skipCache,
      });

      if (statusCode !== 200 || response.status !== "ok") {
        request.log.warn(
          {
            statusCode,
            healthStatus: response.status,
            db: response.db,
            redis: response.redis,
            services: response.services,
          },
          "[HealthCheck] System health check reported non-healthy status",
        );
      }

      return reply.status(statusCode).send(response);
    },
  );

  app.get(
    "/live",
    {
      schema: {
        tags: healthTags,
        summary: "Container liveness probe",
        description:
          "Returns 200 OK immediately if the HTTP process is running",
        response: {
          200: livenessResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      return reply.status(200).send({
        status: "ok",
      });
    },
  );

  app.get(
    "/ready",
    {
      schema: {
        tags: healthTags,
        summary: "Container readiness probe",
        description:
          "Verifies critical infrastructure dependencies (PostgreSQL, Redis, and BullMQ queues) before accepting traffic; returns 503 when critical dependencies fail",
        querystring: healthQuerySchema,
        response: {
          200: healthCheckResponseSchema,
          503: healthCheckResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = healthQuerySchema.parse(request.query ?? {});
      const skipCache = Boolean(
        query.fresh !== undefined &&
        query.fresh !== "false" &&
        query.fresh !== "0",
      );
      const { response, statusCode } = await healthService.checkHealth({
        skipCache,
        readiness: true,
      });

      if (statusCode !== 200 || response.status !== "ok") {
        request.log.warn(
          {
            statusCode,
            healthStatus: response.status,
            db: response.db,
            redis: response.redis,
            services: response.services,
          },
          "[HealthCheck] Readiness probe reported non-healthy status",
        );
      }

      return reply.status(statusCode).send(response);
    },
  );
};
