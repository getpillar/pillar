import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { backgroundQueue } from "@/common/integrations/notifications.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

export const ownerReportRoutes: FastifyPluginAsync = async (fastify) => {
  const createSchema = z.object({
    startDate: z.string().transform((str) => new Date(str)),
    endDate: z.string().transform((str) => new Date(str)),
  });

  fastify.post(
    "/projects/:projectId/owner-reports",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const data = createSchema.parse(request.body);

      const report = await fastify.prisma.ownerWeeklyReport.create({
        data: {
          tenantId,
          projectId,
          startDate: data.startDate,
          endDate: data.endDate,
          status: "GENERATING",
        },
      });

      await backgroundQueue.add("generate-owner-report", {
        tenantId,
        projectId,
        reportId: report.id,
        startDate: data.startDate,
        endDate: data.endDate,
      });

      return reply.status(202).send({
        success: true,
        message: "Owner Report generation started in the background",
        data: report,
      });
    },
  );

  fastify.get(
    "/projects/:projectId/owner-reports",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const reports = await fastify.prisma.ownerWeeklyReport.findMany({
        where: { tenantId, projectId },
        orderBy: { createdAt: "desc" },
      });

      return sendSuccess(reply, reports);
    },
  );
};
