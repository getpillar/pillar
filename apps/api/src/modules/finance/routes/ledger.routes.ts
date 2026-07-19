import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { ledgerService } from "@/modules/finance/services/ledger.service";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

export const ledgerRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/ledger",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Finance"],
        summary: "Get Project Financial Ledger",
        params: z.object({
          projectId: z.string().uuid(),
        }),
        querystring: z.object({
          limit: z.coerce.number().min(1).max(100).optional().default(50),
          offset: z.coerce.number().min(0).optional().default(0),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const { limit, offset } = request.query as {
        limit: number;
        offset: number;
      };
      const tenantId = requireTenantId(request);

      const ledgerData = await ledgerService.getProjectLedger(
        tenantId,
        projectId,
        { limit, offset },
      );

      return sendSuccess(reply, ledgerData);
    },
  );
};
