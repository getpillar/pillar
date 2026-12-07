import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  sendConflict,
  sendNotFound,
  sendSuccess,
} from "@/common/utils/response.util.js";
import { dlqService } from "@/common/services/dlq.service.js";
import {
  bulkReplayBodySchema,
  dlqJobParamsSchema,
  dlqQueueParamsSchema,
  listDlqAlertsQuerySchema,
  listDlqJobsQuerySchema,
} from "../schemas/dlq.schema.js";

const dlqTags = ["System", "Queues", "DLQ"];

export const dlqRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/v1/queues/dlq - List failed/dead-lettered jobs for the active tenant
  fastify.get(
    "/dlq",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: dlqTags,
        summary:
          "List dead-lettered / failed BullMQ jobs for the current tenant",
        querystring: listDlqJobsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as z.infer<typeof listDlqJobsQuerySchema>;
      const result = await dlqService.listDlqJobs({
        tenantId,
        queueName: query.queueName,
        exhaustedOnly: query.exhaustedOnly,
        page: query.page,
        limit: query.limit,
      });
      return sendSuccess(reply, result);
    },
  );

  // GET /api/v1/queues/dlq/alerts - List recent exhausted-retry DLQ alerts for the active tenant
  fastify.get(
    "/dlq/alerts",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: dlqTags,
        summary:
          "List recent DLQ alerts triggered after max retries for the current tenant",
        querystring: listDlqAlertsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as z.infer<typeof listDlqAlertsQuerySchema>;
      const alerts = await dlqService.listDlqAlerts({
        tenantId,
        queueName: query.queueName,
        limit: query.limit,
      });
      return sendSuccess(reply, { alerts });
    },
  );

  // POST /api/v1/queues/dlq/:queueName/jobs/:jobId/retry - Replay a failed job belonging to the active tenant
  fastify.post(
    "/dlq/:queueName/jobs/:jobId/retry",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: dlqTags,
        summary: "Replay a single failed BullMQ job",
        params: dlqJobParamsSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { queueName, jobId } = request.params as z.infer<
        typeof dlqJobParamsSchema
      >;

      const result = await dlqService.replayFailedJob(queueName, jobId, {
        tenantId,
      });

      if (result.status === "not_found") {
        return sendNotFound(reply, "Failed queue job");
      }
      if (result.status === "not_failed") {
        return sendConflict(
          reply,
          "JOB_NOT_FAILED",
          `Job ${jobId} is currently in '${result.currentState}' state and cannot be replayed from DLQ`,
        );
      }

      return sendSuccess(reply, result);
    },
  );

  // POST /api/v1/queues/dlq/:queueName/retry - Bulk replay failed jobs for the active tenant
  fastify.post(
    "/dlq/:queueName/retry",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: dlqTags,
        summary:
          "Bulk replay failed BullMQ jobs in a queue for the current tenant",
        params: dlqQueueParamsSchema,
        body: bulkReplayBodySchema.optional(),
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { queueName } = request.params as z.infer<
        typeof dlqQueueParamsSchema
      >;
      const body: Partial<z.infer<typeof bulkReplayBodySchema>> =
        (request.body as
          | Partial<z.infer<typeof bulkReplayBodySchema>>
          | undefined) ?? {};

      const result = await dlqService.replayFailedJobs(queueName, {
        tenantId,
        limit: body.limit,
        exhaustedOnly: body.exhaustedOnly,
      });

      return sendSuccess(reply, result);
    },
  );

  // DELETE /api/v1/queues/dlq/:queueName/jobs/:jobId - Discard a poison-pill failed job
  fastify.delete(
    "/dlq/:queueName/jobs/:jobId",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: dlqTags,
        summary: "Discard a failed BullMQ job from the DLQ",
        params: dlqJobParamsSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { queueName, jobId } = request.params as z.infer<
        typeof dlqJobParamsSchema
      >;

      const result = await dlqService.discardFailedJob(queueName, jobId, {
        tenantId,
      });

      if (result.status === "not_found") {
        return sendNotFound(reply, "Failed queue job");
      }
      if (result.status === "not_failed") {
        return sendConflict(
          reply,
          "JOB_NOT_FAILED",
          `Job ${jobId} is currently in '${result.currentState}' state and cannot be discarded from DLQ`,
        );
      }

      return sendSuccess(reply, result);
    },
  );
};
