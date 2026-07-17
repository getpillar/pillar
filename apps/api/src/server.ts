import { serverConfig, monitoringConfig } from "@pillar/config";
import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

if (monitoringConfig.sentryDsn) {
  Sentry.init({
    dsn: monitoringConfig.sentryDsn,
    environment: serverConfig.nodeEnv,
    integrations: [nodeProfilingIntegration()],
    // Performance Monitoring
    tracesSampleRate: 1.0, // Capture 100% of the transactions
    // Set sampling rate for profiling
    profilesSampleRate: 1.0,
  });
}

import { buildApp } from "@/app.js";
import { logger } from "@/common/logger.js";
import { setDbLogger } from "@pillar/database";

setDbLogger(logger);

const PORT = serverConfig.port;
const HOST = serverConfig.host;

async function start() {
  const app = await buildApp();

  //  Graceful shutdown
  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}. Shutting down gracefully…`);
    try {
      await app.close();
      app.log.info("Server closed successfully");
      process.exit(0);
    } catch (err) {
      app.log.error(err, "Error during graceful shutdown");
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  try {
    await app.listen({ port: PORT, host: HOST });
    app.log.info(`🚀 Server running at http://${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
