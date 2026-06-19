import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as ErpWebhookService from "../services/erp-webhook.service.js";

const webhookParamSchema = z.object({
  provider: z.string(),
});

export const erpWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/:provider", async (request, reply) => {
    const { provider } = webhookParamSchema.parse(request.params);
    const signature =
      request.headers["x-erp-signature"] || request.headers["x-signature"];

    const result = await ErpWebhookService.processWebhook(
      provider,
      signature,
      request.body,
      fastify.log,
    );

    return reply.send({ success: true, ...result.data });
  });
};
