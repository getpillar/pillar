import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as ErpWebhookService from "@/modules/erp/services/erp-webhook.service.js";
import { sendSuccess } from "@/common/utils/response.util.js";

const webhookParamSchema = z.object({
  provider: z.string(),
});

export const erpWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/:provider",
    { config: { rawBody: true } },
    async (request, reply) => {
      const { provider } = webhookParamSchema.parse(request.params);
      const signature =
        request.headers["x-erp-signature"] || request.headers["x-signature"];

      try {
        const result = await ErpWebhookService.processWebhook(
          provider,
          signature,
          request.body,
          request.rawBody,
          fastify.log,
        );

        return sendSuccess(reply, result.data);
      } catch (err: unknown) {
        if ((err as Error).message === "UNAUTHORIZED") {
          throw fastify.httpErrors.unauthorized("Invalid webhook signature");
        }
        throw err;
      }
    },
  );
};
