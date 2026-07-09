import pino from "pino";
import { serverConfig } from "@pillar/config";

const isDev = serverConfig.isDev;
const isTest = serverConfig.isTest;

// Set log level based on environment
const level = isTest ? "silent" : "info";

export const logger = pino({
  level,
  base: {
    service: "pillar-api",
    env: serverConfig.nodeEnv,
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
