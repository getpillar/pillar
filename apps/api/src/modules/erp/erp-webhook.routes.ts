import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

const webhookParamSchema = z.object({
  provider: z.string(),
});

export const erpWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/:provider", async (request, reply) => {
    const { provider } = webhookParamSchema.parse(request.params);
    const signature = request.headers["x-erp-signature"] || request.headers["x-signature"];
    
    // In a real system, the signature should be validated.
    // We mock the successful ingestion of the webhook here.
    if (!signature) {
      fastify.log.warn(`Webhook received from ${provider} without signature.`);
    }

    fastify.log.info(`Received webhook from ${provider}: ${JSON.stringify(request.body)}`);

    return reply.send({ success: true, received: true });
  });
};
