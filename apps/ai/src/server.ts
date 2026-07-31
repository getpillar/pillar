import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import { pillarAIConfig, serverConfig } from "@pillar/config";
import { prisma, setDbLogger } from "@pillar/database";
import { logger } from "@/common/logger.js";

setDbLogger(logger);

let cachedDbStatus: { status: string; expiresAt: number } | null = null;
const HEALTH_CACHE_TTL_MS = 5_000; // 5s DB check cache for liveness probes

export async function buildApp() {
  const app = Fastify({
    loggerInstance: logger,
    genReqId: () => crypto.randomUUID(),
  });

  await app.register(helmet, {
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  });
  await app.register(cors, {
    origin: serverConfig.corsOrigin,
    credentials: true,
  });
  await app.register(sensible);

  // Health check endpoint
  app.get("/health", async () => {
    let dbStatus = "unknown";
    const now = Date.now();

    if (cachedDbStatus && cachedDbStatus.expiresAt > now) {
      dbStatus = cachedDbStatus.status;
    } else {
      try {
        await prisma.$queryRaw`SELECT 1`;
        dbStatus = "healthy";
      } catch {
        dbStatus = "unhealthy";
      }
      cachedDbStatus = {
        status: dbStatus,
        expiresAt: now + HEALTH_CACHE_TTL_MS,
      };
    }

    return {
      status: "ok",
      service: "pillar-ai",
      enabled: pillarAIConfig.enabled,
      database: dbStatus,
      timestamp: new Date().toISOString(),
    };
  });

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  return app;
}

const PORT = pillarAIConfig.port || 4100;
const HOST = serverConfig.host || "0.0.0.0";

async function start() {
  const app = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}. Shutting down PillarAI gracefully...`);
    try {
      await app.close();
      app.log.info("PillarAI server closed successfully");
      process.exit(0);
    } catch (err) {
      app.log.error(err, "Error during PillarAI graceful shutdown");
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  try {
    await app.listen({ port: PORT, host: HOST });
    app.log.info(`PillarAI Service running at http://${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

// Start if run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  start();
}
