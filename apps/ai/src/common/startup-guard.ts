import { pillarAIConfig } from "@pillar/config";
import { logger } from "./logger.js";

/**
 * Determines whether the PillarAI Fastify server should boot.
 * If PILLAR_AI_ENABLED is false, returns false so the process can exit cleanly (code 0),
 * releasing memory and compute resources (AWS-2).
 */
export function shouldStartPillarAIServer(
  enabled: boolean = pillarAIConfig.enabled,
): boolean {
  if (!enabled) {
    logger.info(
      "[PillarAI] Service disabled via PILLAR_AI_ENABLED=false. Exiting cleanly (code 0) to scale-to-zero and save compute/memory resources (AWS-2).",
    );
    return false;
  }
  return true;
}

/**
 * Determines whether the PillarAI BullMQ background worker should initialize.
 * If PILLAR_AI_ENABLED is false, returns false so the worker process can exit cleanly (code 0)
 * before establishing Redis connections, intervals, or queue listeners (AWS-2).
 */
export function shouldStartPillarAIWorker(
  enabled: boolean = pillarAIConfig.enabled,
): boolean {
  if (!enabled) {
    logger.info(
      "[PillarAI Worker] Background worker disabled via PILLAR_AI_ENABLED=false. Exiting cleanly (code 0) to save compute/memory resources (AWS-2).",
    );
    return false;
  }
  return true;
}
