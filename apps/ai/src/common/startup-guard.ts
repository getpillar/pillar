import {
  authConfig,
  deriveLegacyPillarAIServiceKey,
  pillarAIConfig,
  serverConfig,
} from "@pillar/config";
import { logger } from "./logger.js";

export interface PillarAISecurityGuardOptions {
  enabled?: boolean;
  nodeEnv?: string;
  serviceKey?: string;
  jwtSecret?: string;
}

/**
 * Validates PillarAI M2M security configuration before booting the HTTP server
 * or background worker in production/staging environments.
 * Refuses startup when PILLAR_AI_SERVICE_KEY is missing, weak, equal to JWT_SECRET,
 * or derived deterministically from JWT_SECRET.
 */
export function validatePillarAISecurityConfig(
  options: PillarAISecurityGuardOptions = {},
): void {
  const enabled = options.enabled ?? pillarAIConfig.enabled;
  if (!enabled) {
    return;
  }

  const nodeEnv = options.nodeEnv ?? serverConfig.nodeEnv;
  if (nodeEnv !== "production" && nodeEnv !== "staging") {
    return;
  }

  const serviceKey = (
    options.serviceKey ??
    pillarAIConfig.serviceKey ??
    ""
  ).trim();
  const jwtSecret = options.jwtSecret ?? authConfig.jwtSecret;

  if (!serviceKey || serviceKey.length < 32) {
    const message =
      "[PillarAI Startup Guard] Refusing startup: PILLAR_AI_SERVICE_KEY must be explicitly configured (minimum 32 characters) in production and staging.";
    logger.fatal({ nodeEnv }, message);
    throw new Error(message);
  }

  if (jwtSecret && serviceKey === jwtSecret) {
    const message =
      "[PillarAI Startup Guard] Refusing startup: PILLAR_AI_SERVICE_KEY must not reuse JWT_SECRET.";
    logger.fatal({ nodeEnv }, message);
    throw new Error(message);
  }

  if (jwtSecret && serviceKey === deriveLegacyPillarAIServiceKey(jwtSecret)) {
    const message =
      "[PillarAI Startup Guard] Refusing startup: PILLAR_AI_SERVICE_KEY must not use a deterministic key derived from JWT_SECRET.";
    logger.fatal({ nodeEnv }, message);
    throw new Error(message);
  }
}

/**
 * Determines whether the PillarAI Fastify server should boot.
 * If PILLAR_AI_ENABLED is false, returns false so the process can exit cleanly (code 0),
 * releasing memory and compute resources (AWS-2).
 */
export function shouldStartPillarAIServer(
  enabled: boolean = pillarAIConfig.enabled,
  securityOptions?: Omit<PillarAISecurityGuardOptions, "enabled">,
): boolean {
  if (!enabled) {
    logger.info(
      "[PillarAI] Service disabled via PILLAR_AI_ENABLED=false. Exiting cleanly (code 0) to scale-to-zero and save compute/memory resources (AWS-2).",
    );
    return false;
  }
  validatePillarAISecurityConfig({ enabled, ...securityOptions });
  return true;
}

/**
 * Determines whether the PillarAI BullMQ background worker should initialize.
 * If PILLAR_AI_ENABLED is false, returns false so the worker process can exit cleanly (code 0)
 * before establishing Redis connections, intervals, or queue listeners (AWS-2).
 */
export function shouldStartPillarAIWorker(
  enabled: boolean = pillarAIConfig.enabled,
  securityOptions?: Omit<PillarAISecurityGuardOptions, "enabled">,
): boolean {
  if (!enabled) {
    logger.info(
      "[PillarAI Worker] Background worker disabled via PILLAR_AI_ENABLED=false. Exiting cleanly (code 0) to save compute/memory resources (AWS-2).",
    );
    return false;
  }
  validatePillarAISecurityConfig({ enabled, ...securityOptions });
  return true;
}
