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
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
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
          "Verifies critical infrastructure dependencies before accepting traffic",
        response: {
          200: healthCheckResponseSchema,
          503: healthCheckResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      const { response, statusCode } = await healthService.checkHealth();
      return reply.status(statusCode).send(response);
    },
  );
};
