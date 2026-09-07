import type { FastifyPluginAsync } from "fastify";
import { healthService } from "@/modules/health/services/health.service.js";

export const healthRoutes: FastifyPluginAsync = async (app) => {
  /**
   * Primary comprehensive health check for monitoring and load balancers.
   */
  app.get("/", async (request, reply) => {
    const skipCache = Boolean((request.query as { fresh?: string })?.fresh);
    const { response, statusCode } = await healthService.checkHealth({
      skipCache,
    });

    return reply.status(statusCode).send(response);
  });

  /**
   * Kubernetes/Container Liveness probe.
   * Returns 200 OK immediately if the process is running.
   */
  app.get("/live", async (_request, reply) => {
    return reply.status(200).send({
      status: "ok",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });

  /**
   * Kubernetes/Container Readiness probe.
   * Verifies infrastructure dependencies before receiving traffic.
   */
  app.get("/ready", async (_request, reply) => {
    const { response, statusCode } = await healthService.checkHealth();
    return reply.status(statusCode).send(response);
  });
};
