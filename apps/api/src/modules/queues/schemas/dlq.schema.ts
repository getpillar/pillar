import { z } from "zod";
import { MANAGED_QUEUE_NAMES } from "@/common/services/dlq.service.js";

export const queueNameSchema = z.enum(MANAGED_QUEUE_NAMES);

export const listDlqJobsQuerySchema = z.object({
  queueName: queueNameSchema.optional(),
  exhaustedOnly: z.preprocess((val) => {
    if (typeof val === "string") {
      if (val === "true" || val === "1") return true;
      if (val === "false" || val === "0") return false;
    }
    return val;
  }, z.boolean().optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listDlqAlertsQuerySchema = z.object({
  queueName: queueNameSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const dlqJobParamsSchema = z.object({
  queueName: queueNameSchema,
  jobId: z.string().min(1).max(256),
});

export const dlqQueueParamsSchema = z.object({
  queueName: queueNameSchema,
});

export const bulkReplayBodySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  exhaustedOnly: z.boolean().optional(),
});
