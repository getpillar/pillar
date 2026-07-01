import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { searchService } from "../services/search.service.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";

export const searchRoutes: FastifyPluginAsync = async (app) => {
  app.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const { q } = z.object({ q: z.string().min(1) }).parse(request.query);
    const tenantId = request.tenantId!;

    const results = await searchService.globalSearch(q, tenantId);

    return reply.send({
      status: "success",
      data: results,
    });
  });
};
