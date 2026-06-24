import fp from "fastify-plugin";
import { Queue, Worker, Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "../common/redis.js";
import {
  processNotificationsWork,
  backgroundQueue,
} from "../common/integrations/notifications.js";
import {
  generateLienWaiverPdf,
  generateOwnerWeeklyReportPdf,
} from "../common/integrations/pdf-generator.js";

export const queuePlugin = fp(async (fastify) => {
  const connection = createRedisConnection();

  // Use the queue exported from notifications to avoid duplicate redis connections
  // or define it directly there. We will just use the imported backgroundQueue here.

  // Expose the queue on the fastify instance
  fastify.decorate("queues", {
    background: backgroundQueue,
  });

  // Example Worker implementation - in a real app, this might be in a separate process
  // We attach it here for demonstration of the Staff SWE background tasks solution
  const worker = new Worker(
    "background-jobs",
    async (job: Job) => {
      fastify.log.info(`[Worker] Processing job ${job.id} of type ${job.name}`);

      switch (job.name) {
        case "process-notifications":
          fastify.log.info(
            `[Worker] Processing notifications for type: ${job.data.type}`,
          );
          await processNotificationsWork(fastify.prisma, job.data);
          fastify.log.info(`[Worker] Notifications dispatched!`);
          break;
        case "generate-pdf":
          fastify.log.info(
            `[Worker] Generating PDF for document: ${job.data.documentId}`,
          );
          // simulate work
          await new Promise((resolve) => setTimeout(resolve, 3000));
          fastify.log.info(`[Worker] PDF generated: ${job.data.documentId}`);
          break;
        case "generate-lien-waiver": {
          fastify.log.info(
            `[Worker] Generating Lien Waiver PDF for project: ${job.data.projectId}`,
          );
          const waiverUrl = await generateLienWaiverPdf({
            tenantId: job.data.tenantId,
            projectId: job.data.projectId,
            waiverId: job.data.waiverId,
            type: job.data.type,
            amount: Number(job.data.amount),
          });
          // In a real implementation we would update the DB record with this URL
          await fastify.prisma.lienWaiver.update({
            where: { id: job.data.waiverId },
            data: { documentUrl: waiverUrl, status: "PENDING_SIGNATURE" },
          });
          fastify.log.info(`[Worker] Lien Waiver generated: ${waiverUrl}`);
          break;
        }
        case "generate-owner-report": {
          fastify.log.info(
            `[Worker] Generating Owner Report PDF for project: ${job.data.projectId}`,
          );
          const reportUrl = await generateOwnerWeeklyReportPdf({
            tenantId: job.data.tenantId,
            projectId: job.data.projectId,
            reportId: job.data.reportId,
            startDate: new Date(job.data.startDate),
            endDate: new Date(job.data.endDate),
          });
          await fastify.prisma.ownerWeeklyReport.update({
            where: { id: job.data.reportId },
            data: { documentUrl: reportUrl, status: "COMPLETED" },
          });
          fastify.log.info(`[Worker] Owner Report generated: ${reportUrl}`);
          break;
        }
        case "send-email":
          fastify.log.info(`[Worker] Sending email to: ${job.data.to}`);
          await new Promise((resolve) => setTimeout(resolve, 1000));
          fastify.log.info(`[Worker] Email sent!`);
          break;
        default:
          fastify.log.warn(`[Worker] Unknown job type: ${job.name}`);
      }
      return { success: true };
    },
    { connection: connection as unknown as ConnectionOptions },
  );

  worker.on("completed", (job) => {
    fastify.log.info(`[Worker] Job ${job.id} completed!`);
  });

  worker.on("failed", (job, err) => {
    fastify.log.error(
      `[Worker] Job ${job?.id} failed with error: ${err.message}`,
    );
  });

  // Graceful shutdown
  fastify.addHook("onClose", async () => {
    await backgroundQueue.close();
    await worker.close();
    connection.disconnect();
  });
});

declare module "fastify" {
  interface FastifyInstance {
    queues: {
      background: Queue;
    };
  }
}
