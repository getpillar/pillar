import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { searchService } from "../services/search.service.js";

export const searchRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    async (request, reply) => {
      const { q } = z.object({ q: z.string().min(1) }).parse(request.query);
      // We rely on authGuardPlugin being registered before this route, 
      // which sets request.tenantId.
      const tenantId = request.tenantId!;

      const results = await searchService.globalSearch(q, tenantId);

      return reply.send({
        status: "success",
        data: results,
      });
    }
  );
};
