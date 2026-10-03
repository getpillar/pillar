import pino from "pino";
import {
  getServiceLoggerOptions,
  resolveLogLevel,
  type LogLevel,
} from "@pillar/config";

export { resolveLogLevel, type LogLevel };

export const logger = pino(getServiceLoggerOptions("pillar-api"));
