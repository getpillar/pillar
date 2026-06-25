import crypto from "node:crypto";
import { env } from "@pillar/config";

export const processWebhook = async (
  provider: string,
  signature: string | string[] | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any,
  rawBody: string | Buffer | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  logger: any,
) => {
  if (env.NODE_ENV === "development" && !env.ERP_WEBHOOK_SECRET) {
    logger.warn(
      `Bypassing webhook signature verification for ${provider} in development mode.`,
    );
  } else {
    if (!signature || typeof signature !== "string") {
      logger.warn(`Webhook received from ${provider} without valid signature.`);
      throw new Error("UNAUTHORIZED");
    }

    if (!env.ERP_WEBHOOK_SECRET) {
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
      .createHmac("sha256", env.ERP_WEBHOOK_SECRET)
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
  }

  logger.info(`Received webhook from ${provider}: ${JSON.stringify(body)}`);

  return { data: { received: true } };
};
