import pino from "pino";
import { env } from "@pillar/config";

const isDev = env.NODE_ENV === "development";
const isTest = env.NODE_ENV === "test";

// Set log level based on environment
const level = isTest ? "silent" : "info";

export const logger = pino({
  level,
  base: {
    service: "pillar-api",
    env: env.NODE_ENV,
  },
  // In development, use pino-pretty. In production, output structured JSON.
  transport: isDev
    ? {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname,env,service",
        },
      }
    : undefined,
});
