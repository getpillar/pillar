import type { FastifyPluginAsync } from "fastify";
import { SearchQuerySchema, type SearchEntityType } from "@pillar/shared";
import { searchService } from "@/modules/search/services/search.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

// Backward compatibility alias
export const searchQueryParamsSchema = SearchQuerySchema;

const searchTags = ["Search"];

export const searchRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", requireTenant);
  app.addHook("preHandler", requireUser);

  app.get(
    "/",
    {
      schema: {
        tags: searchTags,
        summary: "Global Multi-Entity Search",
        description:
          "Execute a universal federated search across projects, tasks, users, RFIs, submittals, documents, change orders, purchase orders, vendors, subcontractors, equipment, and daily reports with strict multi-tenant scoping and project-level RBAC partitioning.",
        querystring: SearchQuerySchema,
      },
    },
    async (request, reply) => {
      const query = SearchQuerySchema.parse(request.query);
      const tenantId = requireTenantId(request);

      const results = await searchService.globalSearch(query.q, tenantId, {
        type: query.type as SearchEntityType | "all",
        limit: query.limit,
        userId: request.userId,
        userRole: request.userRole,
      });

      return sendSuccess(reply, results);
    },
  );
};
