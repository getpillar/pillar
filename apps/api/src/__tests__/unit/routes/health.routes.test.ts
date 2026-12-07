import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { errorHandler } from "@/plugins/error.plugin.js";
import { healthRoutes } from "@/modules/health/routes/health.routes.js";
import { healthService } from "@/modules/health/services/health.service.js";

vi.mock("@/modules/health/services/health.service.js", () => ({
  healthService: {
    checkHealth: vi.fn(),
  },
}));

describe("Health Routes — OpenAPI Schemas & Fresh Param Validation", () => {
  let app: FastifyInstance;

  const mockHealthyResponse = {
    status: "ok" as const,
    timestamp: new Date().toISOString(),
    uptime: 123.45,
    version: "0.0.1",
    environment: "test",
    nodeVersion: process.version,
    commitSha: "mock-sha-12345",
    db: "ok" as const,
    redis: "ok" as const,
    services: {
      database: { status: "healthy" as const, latencyMs: 5 },
      redis: { status: "healthy" as const, latencyMs: 2 },
      queues: {
        status: "healthy" as const,
        details: { activeQueues: ["system"] },
      },
      worker: { status: "healthy" as const, details: { pid: 9999 } },
    },
  };

  const mockUnhealthyResponse = {
    status: "unhealthy" as const,
    timestamp: new Date().toISOString(),
    uptime: 123.45,
    version: "0.0.1",
    environment: "test",
    nodeVersion: process.version,
    db: "error" as const,
    redis: "ok" as const,
    services: {
      database: {
        status: "unhealthy" as const,
        message: "Database connection failed",
      },
      redis: { status: "healthy" as const, latencyMs: 2 },
      queues: { status: "healthy" as const },
      worker: { status: "healthy" as const },
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    await app.register(healthRoutes, { prefix: "/health" });
    await app.ready();
  });

  describe("GET /health", () => {
    it("returns 200 OK and validates response against OpenAPI schema", async () => {
      vi.mocked(healthService.checkHealth).mockResolvedValueOnce({
        response: mockHealthyResponse,
        statusCode: 200,
      });

      const res = await app.inject({
        method: "GET",
        url: "/health",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.status).toBe("ok");
      expect(json.db).toBe("ok");
      expect(json.version).toBe("0.0.1");
      expect(json.environment).toBe("test");
      expect(json.nodeVersion).toBe(process.version);
      expect(json.commitSha).toBe("mock-sha-12345");
      expect(json.services.database.status).toBe("healthy");
      expect(healthService.checkHealth).toHaveBeenCalledWith({
        skipCache: false,
      });
    });

    it("parses ?fresh=true and triggers cache bypass", async () => {
      vi.mocked(healthService.checkHealth).mockResolvedValueOnce({
        response: mockHealthyResponse,
        statusCode: 200,
      });

      const res = await app.inject({
        method: "GET",
        url: "/health?fresh=true",
      });

      expect(res.statusCode).toBe(200);
      expect(healthService.checkHealth).toHaveBeenCalledWith({
        skipCache: true,
      });
    });

    it("parses ?fresh=false and does not trigger cache bypass", async () => {
      vi.mocked(healthService.checkHealth).mockResolvedValueOnce({
        response: mockHealthyResponse,
        statusCode: 200,
      });

      const res = await app.inject({
        method: "GET",
        url: "/health?fresh=false",
      });

      expect(res.statusCode).toBe(200);
      expect(healthService.checkHealth).toHaveBeenCalledWith({
        skipCache: false,
      });
    });

    it("returns 503 Service Unavailable and emits route-level structured log when core dependency is unhealthy", async () => {
      const warnSpy = vi.spyOn(app.log, "warn");
      vi.mocked(healthService.checkHealth).mockResolvedValueOnce({
        response: mockUnhealthyResponse,
        statusCode: 503,
      });

      const res = await app.inject({
        method: "GET",
        url: "/health",
      });

      expect(res.statusCode).toBe(503);
      const json = res.json();
      expect(json.status).toBe("unhealthy");
      expect(json.db).toBe("error");
      expect(json.services.database.message).toBe("Database connection failed");
      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 503,
          healthStatus: "unhealthy",
          db: "error",
        }),
        expect.stringContaining(
          "System health check reported non-healthy status",
        ),
      );
    });
  });

  describe("GET /health/live", () => {
    it("returns 200 OK immediately with minimal liveness response schema", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/health/live",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json).toEqual({
        status: "ok",
      });
      expect(json.uptime).toBeUndefined();
      expect(json.timestamp).toBeUndefined();
    });
  });

  describe("GET /health/ready", () => {
    it("returns 200 OK and validates readiness dependencies", async () => {
      vi.mocked(healthService.checkHealth).mockResolvedValueOnce({
        response: mockHealthyResponse,
        statusCode: 200,
      });

      const res = await app.inject({
        method: "GET",
        url: "/health/ready",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.status).toBe("ok");
      expect(json.services.queues.status).toBe("healthy");
      expect(healthService.checkHealth).toHaveBeenCalledWith({
        skipCache: false,
        readiness: true,
      });
    });

    it("parses ?fresh=true on /health/ready and enforces readiness mode", async () => {
      vi.mocked(healthService.checkHealth).mockResolvedValueOnce({
        response: mockHealthyResponse,
        statusCode: 200,
      });

      const res = await app.inject({
        method: "GET",
        url: "/health/ready?fresh=true",
      });

      expect(res.statusCode).toBe(200);
      expect(healthService.checkHealth).toHaveBeenCalledWith({
        skipCache: true,
        readiness: true,
      });
    });

    it("returns 503 and emits structured log when dependencies are unready", async () => {
      const warnSpy = vi.spyOn(app.log, "warn");
      vi.mocked(healthService.checkHealth).mockResolvedValueOnce({
        response: mockUnhealthyResponse,
        statusCode: 503,
      });

      const res = await app.inject({
        method: "GET",
        url: "/health/ready",
      });

      expect(res.statusCode).toBe(503);
      const json = res.json();
      expect(json.status).toBe("unhealthy");
      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 503,
          healthStatus: "unhealthy",
        }),
        expect.stringContaining("Readiness probe reported non-healthy status"),
      );
    });
  });
});
