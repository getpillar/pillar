import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as ErpWebhookService from "@/modules/erp/services/erp-webhook.service.js";
import { sendSuccess } from "@/common/utils/response.util.js";

const webhookParamSchema = z.object({
  provider: z.string(),
});

const webhookQuerySchema = z.object({
  tenantId: z.string().uuid().optional(),
  connectionId: z.string().uuid().optional(),
});

export const erpWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/:provider",
    { config: { rawBody: true } },
    async (request, reply) => {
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
