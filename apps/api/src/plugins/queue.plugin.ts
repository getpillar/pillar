import fp from "fastify-plugin";
import { Queue } from "bullmq";
import {
  backgroundQueue,
} from "../common/integrations/notifications.js";

export const queuePlugin = fp(async (fastify) => {
  // Use the queue exported from notifications
  // Expose the queue on the fastify instance
  fastify.decorate("queues", {
    background: backgroundQueue,
  });

  // Graceful shutdown
  fastify.addHook("onClose", async () => {
    await backgroundQueue.close();
  });
});

declare module "fastify" {
  interface FastifyInstance {
    queues: {
      background: Queue;
    };
  }
}
