import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { searchService } from "@/modules/search/services/search.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

export const searchRoutes: FastifyPluginAsync = async (app) => {
  app.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const { q } = z.object({ q: z.string().min(1) }).parse(request.query);
    const tenantId = requireTenantId(request);

    const results = await searchService.globalSearch(q, tenantId);

    return sendSuccess(reply, results);
  });
};
