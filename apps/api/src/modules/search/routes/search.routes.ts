import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { searchService } from "@/modules/search/services/search.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";
import type { SearchEntityType } from "@pillar/shared";

const searchQueryParamsSchema = z.object({
  q: z.string().min(1, "Search query cannot be empty"),
  type: z
    .enum([
      "all",
      "project",
      "task",
      "user",
      "rfi",
      "submittal",
      "document",
      "change_order",
      "purchase_order",
      "vendor",
      "subcontractor",
      "equipment",
      "daily_report",
    ])
    .optional()
    .default("all"),
  limit: z.coerce.number().int().min(1).max(50).optional().default(8),
});

export const searchRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    {
      preHandler: [requireTenant],
      schema: {
        querystring: {
          type: "object",
          required: ["q"],
          properties: {
            q: { type: "string", minLength: 1 },
            type: {
              type: "string",
              enum: [
                "all",
                "project",
                "task",
                "user",
                "rfi",
                "submittal",
                "document",
                "change_order",
                "purchase_order",
                "vendor",
                "subcontractor",
                "equipment",
                "daily_report",
              ],
            },
            limit: { type: "integer", minimum: 1, maximum: 50 },
          },
        },
      },
    },
    async (request, reply) => {
      const query = searchQueryParamsSchema.parse(request.query);
      const tenantId = requireTenantId(request);

      const results = await searchService.globalSearch(query.q, tenantId, {
        type: query.type as SearchEntityType | "all",
        limit: query.limit,
      });

      return sendSuccess(reply, results);
    },
  );
};
