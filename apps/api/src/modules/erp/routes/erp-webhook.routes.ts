import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as ErpWebhookService from "@/modules/erp/services/erp-webhook.service.js";
import {
  sendSuccess,
  sendTooManyRequests,
  sendUnauthorized,
  sendBadRequest,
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
  fastify.post<{
    Params: z.infer<typeof webhookParamSchema>;
    Querystring: z.infer<typeof webhookQuerySchema>;
  }>(
    "/:provider",
    {
      config: {
        rawBody: true,
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["ERP Webhooks"],
        summary: "Process inbound ERP webhook event",
        params: webhookParamSchema,
        querystring: webhookQuerySchema,
      },
    },
    async (request, reply) => {
      if (!(await erpWebhookRateLimiter.check(request.ip))) {
        request.log.warn({ ip: request.ip }, "ERP webhook rate limit exceeded");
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
        request.headers["webhook-timestamp"] ||
        request.headers["x-webhook-timestamp"];

      const deliveryId =
        request.headers["x-delivery-id"] ||
        request.headers["webhook-id"] ||
        request.headers["x-webhook-id"] ||
        request.headers["x-request-id"] ||
        request.headers["x-procore-event-id"] ||
        request.headers["intuit-event-id"];

      const rawTenantHeader = request.headers["x-tenant-id"];
      const rawConnectionHeader = request.headers["x-connection-id"];
      const headerTenantId =
        typeof rawTenantHeader === "string" ? rawTenantHeader : undefined;
      const headerConnectionId =
        typeof rawConnectionHeader === "string"
          ? rawConnectionHeader
          : undefined;

      const uuidCheck = z.string().uuid();
      if (
        (headerTenantId && !uuidCheck.safeParse(headerTenantId).success) ||
        (headerConnectionId && !uuidCheck.safeParse(headerConnectionId).success)
      ) {
        return sendBadRequest(
          reply,
          "INVALID_IDENTIFIER",
          "Invalid X-Tenant-ID or X-Connection-ID header format",
        );
      }

      const tenantId = headerTenantId || query.tenantId;
      const connectionId = headerConnectionId || query.connectionId;

      request.log.info(
        { provider, tenantId, connectionId, deliveryId },
        "Inbound ERP webhook received",
      );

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
          logger: request.log,
        });

        request.log.info(
          { provider, tenantId, connectionId, deliveryId, result: result.data },
          "Inbound ERP webhook processed successfully",
        );

        return sendSuccess(reply, result.data);
      } catch (err: unknown) {
        request.log.warn(
          { provider, tenantId, connectionId, deliveryId, err },
          "Inbound ERP webhook processing failed",
        );
        const errorMessage = (err as Error).message;
        if (errorMessage === "UNAUTHORIZED") {
          return sendUnauthorized(
            reply,
            "UNAUTHORIZED",
            "Invalid webhook signature, missing timestamp, or unconfigured secret",
          );
        }
        if (errorMessage === "REPLAY_ATTACK") {
          return sendBadRequest(
            reply,
            "REPLAY_ATTACK",
            "Webhook request expired (replay protection)",
          );
        }
        if (errorMessage === "INVALID_PROVIDER") {
          return sendBadRequest(
            reply,
            "INVALID_PROVIDER",
            "Unsupported ERP provider",
          );
        }
        throw err;
      }
    },
  );
};
