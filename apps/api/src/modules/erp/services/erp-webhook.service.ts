import crypto from "node:crypto";
import { securityConfig } from "@pillar/config";
import type { FastifyBaseLogger } from "fastify";

export const processWebhook = async (
  provider: string,
  signature: string | string[] | undefined,
  body: unknown,
  rawBody: string | Buffer | undefined,
  logger: FastifyBaseLogger,
) => {
  if (!signature || typeof signature !== "string") {
    logger.warn(`Webhook received from ${provider} without valid signature.`);
    throw new Error("UNAUTHORIZED");
  }

  if (!securityConfig.erpWebhookSecret) {
    logger.error("ERP_WEBHOOK_SECRET is not configured.");
    throw new Error("UNAUTHORIZED");
  }

  if (!rawBody) {
    logger.error(
      "No rawBody found on webhook request. Cannot verify signature.",
    );
    throw new Error("UNAUTHORIZED");
  }

  const computedSignature = crypto
    .createHmac("sha256", securityConfig.erpWebhookSecret!)
    .update(rawBody)
    .digest("hex");

  const signatureBuffer = Buffer.from(signature, "utf8");
  const computedBuffer = Buffer.from(computedSignature, "utf8");

  if (
    signatureBuffer.length !== computedBuffer.length ||
    !crypto.timingSafeEqual(signatureBuffer, computedBuffer)
  ) {
    logger.warn(`Invalid webhook signature from ${provider}.`);
    throw new Error("UNAUTHORIZED");
  }

  logger.info(`Received webhook from ${provider}: ${JSON.stringify(body)}`);

  return { data: { received: true } };
};
