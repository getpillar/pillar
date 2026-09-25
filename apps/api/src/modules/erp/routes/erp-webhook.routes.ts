import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as ErpWebhookService from "@/modules/erp/services/erp-webhook.service.js";
import {
  sendSuccess,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

const webhookParamSchema = z.object({
  provider: z.string(),
});

const webhookQuerySchema = z.object({
  tenantId: z.string().uuid().optional(),
  connectionId: z.string().uuid().optional(),
});

const erpWebhookRateLimiter = new RateLimiter(60, 60 * 1000, "rl:erp-webhook:");

export const erpWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/:provider",
    {
      config: {
        rawBody: true,
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      if (!(await erpWebhookRateLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "TOO_MANY_REQUESTS",
          "Too many webhook requests from this IP",
        );
      }

      const { provider } = webhookParamSchema.parse(request.params);
      const query = webhookQuerySchema.parse(request.query);

      const signature =
        request.headers["intuit-signature"] ||
        request.headers["x-procore-signature"] ||
        request.headers["procore-signature"] ||
        request.headers["x-xero-signature"] ||
        request.headers["x-sage-signature"] ||
        request.headers["x-erp-signature"] ||
        request.headers["x-signature"] ||
        request.headers["x-hub-signature-256"];

      const timestamp =
        request.headers["x-erp-timestamp"] ||
        request.headers["x-request-timestamp"] ||
        request.headers["x-signature-timestamp"] ||
        request.headers["webhook-timestamp"];

      const deliveryId =
        request.headers["x-delivery-id"] ||
        request.headers["webhook-id"] ||
        request.headers["x-webhook-id"] ||
        request.headers["x-request-id"] ||
        request.headers["x-procore-event-id"] ||
        request.headers["intuit-event-id"];

      const tenantId =
        (request.headers["x-tenant-id"] as string | undefined) ||
        query.tenantId;

      const connectionId =
        (request.headers["x-connection-id"] as string | undefined) ||
        query.connectionId;

      try {
        const result = await ErpWebhookService.processWebhook({
          provider,
          signature,
          timestamp,
          deliveryId,
          tenantId,
          connectionId,
          body: request.body,
          rawBody: request.rawBody,
          logger: fastify.log,
        });

        return sendSuccess(reply, result.data);
      } catch (err: unknown) {
        const errorMessage = (err as Error).message;
        if (errorMessage === "UNAUTHORIZED") {
          throw fastify.httpErrors.unauthorized(
            "Invalid webhook signature or unconfigured secret",
          );
        }
        if (errorMessage === "REPLAY_ATTACK") {
          throw fastify.httpErrors.badRequest(
            "Webhook request expired (replay protection)",
          );
        }
        if (errorMessage === "INVALID_PROVIDER") {
          throw fastify.httpErrors.badRequest("Unsupported ERP provider");
        }
        throw err;
      }
    },
  );
};
