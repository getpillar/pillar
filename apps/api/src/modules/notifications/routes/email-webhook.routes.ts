import type { FastifyPluginAsync } from "fastify";
import * as EmailWebhookService from "../services/email-webhook.service.js";
import {
  sendBadRequest,
  sendSuccess,
  sendTooManyRequests,
  sendUnauthorized,
} from "@/common/utils/response.util.js";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

const emailWebhookRateLimiter = new RateLimiter(
  120,
  60 * 1000,
  "rl:email-webhook:",
);

export const emailWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * POST /webhooks
   * Public provider webhook for email hard bounces, soft bounces, and spam complaints.
   * Requires HMAC-SHA256 signature and 5-minute replay timestamp validation.
   */
  fastify.post(
    "/webhooks",
    {
      config: {
        rawBody: true,
        rateLimit: {
          max: 120,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["Notifications", "Email Webhooks"],
        summary: "Handle email bounce and complaint provider webhooks",
      },
    },
    async (request, reply) => {
      if (!(await emailWebhookRateLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "TOO_MANY_REQUESTS",
          "Too many webhook requests from this IP",
        );
      }

      const signature =
        request.headers["x-email-signature"] ||
        request.headers["x-webhook-signature"] ||
        request.headers["x-signature"];
      const timestamp =
        request.headers["x-email-timestamp"] ||
        request.headers["x-webhook-timestamp"];

      try {
        const result = await EmailWebhookService.processEmailWebhook({
          signature,
          timestamp,
          rawBody: request.rawBody,
        });
        return sendSuccess(reply, result);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message === "UNAUTHORIZED") {
          return sendUnauthorized(
            reply,
            "UNAUTHORIZED",
            "Invalid email webhook signature, timestamp, or unconfigured secret",
          );
        }
        if (message === "BAD_REQUEST") {
          return sendBadRequest(
            reply,
            "INVALID_PAYLOAD",
            "Invalid or unsupported email webhook payload",
          );
        }
        throw err;
      }
    },
  );
};
