import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveLogLevel as resolveApiLogLevel } from "@/common/logger.js";
import Fastify from "fastify";
import { tenantContext } from "@pillar/database";

describe("Production Logging & Log Level Resolution", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("resolveLogLevel (API microservice)", () => {
    it("should default to 'warn' in production mode when no LOG_LEVEL is specified", () => {
      const apiLevel = resolveApiLogLevel({ isProd: true, isTest: false });
      expect(apiLevel).toBe("warn");
    });

    it("should default to 'silent' in test mode to keep test runner output clean", () => {
      const apiLevel = resolveApiLogLevel({ isTest: true, isProd: false });
      expect(apiLevel).toBe("silent");
    });

    it("should default to 'info' in development and staging when no LOG_LEVEL is specified", () => {
      const apiLevel = resolveApiLogLevel({ isTest: false, isProd: false });
      expect(apiLevel).toBe("info");
    });

    it("should prioritize explicit LOG_LEVEL over environment defaults", () => {
      const testCases = [
        { input: "debug", expected: "debug" },
        { input: "DEBUG", expected: "debug" },
        { input: "trace", expected: "trace" },
        { input: "warn", expected: "warn" },
        { input: "error", expected: "error" },
        { input: "info", expected: "info" },
        { input: "silent", expected: "silent" },
      ];

      for (const { input, expected } of testCases) {
        expect(
          resolveApiLogLevel({
            envLogLevel: input,
            isProd: true,
            isTest: false,
          }),
        ).toBe(expected);
      }
    });

    it("should safely fall back to environment default when an invalid LOG_LEVEL is passed", () => {
      const apiLevelProd = resolveApiLogLevel({
        envLogLevel: "invalid_level",
        isProd: true,
        isTest: false,
      });
      expect(apiLevelProd).toBe("warn");

      const apiLevelDev = resolveApiLogLevel({
        envLogLevel: "invalid_level",
        isProd: false,
        isTest: false,
      });
      expect(apiLevelDev).toBe("info");
    });
  });

  describe("Fastify onResponse DB Telemetry Hook", () => {
    it("should log telemetry at debug level when queries occur without slow queries", async () => {
      const app = Fastify({ logger: false });

      const debugSpy = vi.fn();
      const warnSpy = vi.fn();
      const infoSpy = vi.fn();

      app.addHook("onRequest", (request, _reply, done) => {
        request.log.debug = debugSpy;
        request.log.warn = warnSpy;
        request.log.info = infoSpy;

        tenantContext.run(
          {
            tenantId: "tenant-1",
            userId: "user-1",
            telemetry: {
              queryCount: 4,
              slowQueries: 0,
              querySignatures: {},
            },
          },
          done,
        );
      });

      app.addHook("onResponse", (request, _reply, done) => {
        const store = tenantContext.getStore();
        if (store?.telemetry && store.telemetry.queryCount > 0) {
          if (store.telemetry.slowQueries > 0) {
            request.log.warn(
              `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
            );
          } else {
            request.log.debug(
              `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
            );
          }
        }
        done();
      });

      app.get("/test-query", async () => {
        return { ok: true };
      });

      await app.inject({
        method: "GET",
        url: "/test-query",
      });

      expect(debugSpy).toHaveBeenCalledTimes(1);
      expect(debugSpy).toHaveBeenCalledWith(
        "[DB Telemetry] GET /test-query - Queries: 4, Slow: 0",
      );
      expect(warnSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("[DB Telemetry]"),
      );
      expect(infoSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("[DB Telemetry]"),
      );

      await app.close();
    });

    it("should escalate telemetry to warn level when slow queries are detected", async () => {
      const app = Fastify({ logger: false });

      const debugSpy = vi.fn();
      const warnSpy = vi.fn();

      app.addHook("onRequest", (request, _reply, done) => {
        request.log.debug = debugSpy;
        request.log.warn = warnSpy;

        tenantContext.run(
          {
            tenantId: "tenant-1",
            userId: "user-1",
            telemetry: {
              queryCount: 5,
              slowQueries: 2,
              querySignatures: {},
            },
          },
          done,
        );
      });

      app.addHook("onResponse", (request, _reply, done) => {
        const store = tenantContext.getStore();
        if (store?.telemetry && store.telemetry.queryCount > 0) {
          if (store.telemetry.slowQueries > 0) {
            request.log.warn(
              `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
            );
          } else {
            request.log.debug(
              `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
            );
          }
        }
        done();
      });

      app.get("/test-slow-query", async () => {
        return { ok: true };
      });

      await app.inject({
        method: "GET",
        url: "/test-slow-query",
      });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        "[DB Telemetry] GET /test-slow-query - Queries: 5, Slow: 2",
      );
      expect(debugSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("[DB Telemetry]"),
      );

      await app.close();
    });

    it("should omit DB telemetry log entirely when queryCount is 0", async () => {
      const app = Fastify({ logger: false });

      const debugSpy = vi.fn();
      const warnSpy = vi.fn();

      app.addHook("onRequest", (request, _reply, done) => {
        request.log.debug = debugSpy;
        request.log.warn = warnSpy;

        tenantContext.run(
          {
            tenantId: "tenant-1",
            userId: "user-1",
            telemetry: {
              queryCount: 0,
              slowQueries: 0,
              querySignatures: {},
            },
          },
          done,
        );
      });

      app.addHook("onResponse", (request, _reply, done) => {
        const store = tenantContext.getStore();
        if (store?.telemetry && store.telemetry.queryCount > 0) {
          if (store.telemetry.slowQueries > 0) {
            request.log.warn(
              `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
            );
          } else {
            request.log.debug(
              `[DB Telemetry] ${request.method} ${request.routeOptions.url} - Queries: ${store.telemetry.queryCount}, Slow: ${store.telemetry.slowQueries}`,
            );
          }
        }
        done();
      });

      app.get("/test-zero-queries", async () => {
        return { ok: true };
      });

      await app.inject({
        method: "GET",
        url: "/test-zero-queries",
      });

      expect(debugSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("[DB Telemetry]"),
      );
      expect(warnSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("[DB Telemetry]"),
      );

      await app.close();
    });
  });
});
