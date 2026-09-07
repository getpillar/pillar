/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import { healthRoutes } from "@/modules/health/routes/health.routes.js";
import { healthService } from "@/modules/health/services/health.service.js";

vi.mock("@/modules/health/services/health.service.js", () => ({
  healthService: {
    checkHealth: vi.fn(),
    clearCache: vi.fn(),
  },
}));

describe("Health Check Routes Plugin (Rank 19)", () => {
  let app: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = Fastify();
    await app.register(healthRoutes, { prefix: "/health" });
    await app.ready();
  });

  it("GET /health returns statusCode and response from healthService", async () => {
    (healthService.checkHealth as any).mockResolvedValueOnce({
      statusCode: 200,
      response: {
        status: "ok",
        timestamp: "2026-09-07T00:00:00.000Z",
        uptime: 50,
        services: {
          database: { status: "healthy", latencyMs: 3 },
          redis: { status: "healthy", latencyMs: 1 },
          queues: { status: "healthy" },
          worker: { status: "healthy" },
        },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe("ok");
    expect(body.services.database.status).toBe("healthy");
  });

  it("GET /health returns 503 when healthService reports unhealthy", async () => {
    (healthService.checkHealth as any).mockResolvedValueOnce({
      statusCode: 503,
      response: {
        status: "unhealthy",
        timestamp: "2026-09-07T00:00:00.000Z",
        uptime: 50,
        services: {
          database: { status: "unhealthy", message: "Database down" },
          redis: { status: "healthy" },
          queues: { status: "healthy" },
          worker: { status: "degraded" },
        },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(res.statusCode).toBe(503);
    const body = res.json();
    expect(body.status).toBe("unhealthy");
    expect(body.services.database.status).toBe("unhealthy");
  });

  it("GET /health/live returns 200 OK immediately for container liveness", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/health/live",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe("ok");
    expect(body).toHaveProperty("uptime");
    expect(healthService.checkHealth).not.toHaveBeenCalled();
  });

  it("GET /health/ready evaluates readiness probe", async () => {
    (healthService.checkHealth as any).mockResolvedValueOnce({
      statusCode: 200,
      response: {
        status: "ok",
        timestamp: "2026-09-07T00:00:00.000Z",
        uptime: 50,
        services: {
          database: { status: "healthy" },
          redis: { status: "healthy" },
          queues: { status: "healthy" },
          worker: { status: "healthy" },
        },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: "/health/ready",
    });

    expect(res.statusCode).toBe(200);
    expect(healthService.checkHealth).toHaveBeenCalled();
  });
});
