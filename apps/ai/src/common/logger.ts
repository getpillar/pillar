import pino from "pino";
import { serverConfig } from "@pillar/config";

const isDev = serverConfig.isDev;
const isTest = serverConfig.isTest;

const level = isTest ? "silent" : "info";

export const logger = pino({
  level,
  base: {
    service: "pillar-ai",
    env: serverConfig.nodeEnv,
  },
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
