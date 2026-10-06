import type { FastifyPluginAsync } from "fastify";
import * as BillingWebhookService from "../services/billing-webhook.service.js";
import {
  sendSuccess,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

const stripeWebhookRateLimiter = new RateLimiter(
  120,
  60 * 1000,
  "rl:stripe-webhook:",
);

export const billingWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * POST /webhook
   * Public Stripe webhook receiving asynchronous lifecycle events.
   * Cryptographically validates HMAC-SHA256 signatures from Stripe.
   */
  fastify.post(
    "/webhook",
    {
      config: {
        rawBody: true,
        rateLimit: {
          max: 120,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      if (!(await stripeWebhookRateLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "TOO_MANY_REQUESTS",
          "Too many webhook requests from this IP",
        );
      }

      const signature = request.headers["stripe-signature"];

      try {
        const result = await BillingWebhookService.processStripeWebhook({
          signature,
          rawBody: request.rawBody,
          logger: fastify.log,
        });

        return sendSuccess(reply, result);
      } catch (err: unknown) {
        const errorMessage = (err as Error).message;
        if (errorMessage === "UNAUTHORIZED") {
          throw fastify.httpErrors.unauthorized(
            "Invalid Stripe signature or unconfigured secret",
          );
        }
        if (errorMessage === "BAD_REQUEST") {
          throw fastify.httpErrors.badRequest("Invalid Stripe webhook payload");
        }
        throw err;
      }
    },
  );
};
