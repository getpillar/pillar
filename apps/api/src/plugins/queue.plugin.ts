import fp from "fastify-plugin";
import { Queue } from "bullmq";
import {
  notificationsQueue,
  reportsQueue,
  bulkImportsQueue,
  analyticsQueue,
  systemQueue,
  pillarAIQueue,
} from "@/common/queues.js";

export const queuePlugin = fp(async (fastify) => {
  fastify.decorate("queues", {
    notifications: notificationsQueue,
    reports: reportsQueue,
    bulkImports: bulkImportsQueue,
    analytics: analyticsQueue,
    system: systemQueue,
  });

  fastify.addHook("onClose", async () => {
    await Promise.all([
      notificationsQueue.close(),
      reportsQueue.close(),
      bulkImportsQueue.close(),
      analyticsQueue.close(),
      systemQueue.close(),
      pillarAIQueue.close(),
    ]);
  });
});

declare module "fastify" {
  interface FastifyInstance {
    queues: {
      notifications: Queue;
      reports: Queue;
      bulkImports: Queue;
      analytics: Queue;
      system: Queue;
    };
  }
}
