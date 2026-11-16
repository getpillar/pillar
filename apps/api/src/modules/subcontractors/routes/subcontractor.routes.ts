import type { FastifyPluginAsync } from "fastify";
import {
  Role,
  CreateSubcontractorSchema,
  UpdateSubcontractorSchema,
  SubcontractorQuerySchema,
  SubcontractorPrequalificationSchema,
} from "@pillar/shared";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import * as SubcontractorService from "@/modules/subcontractors/services/subcontractor.service.js";
import * as GenomeService from "@/modules/subcontractors/services/genome.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
  sendConflict,
} from "@/common/utils/response.util.js";

const subcontractorTags = ["Subcontractors"];

export const subcontractorRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // List subcontractors with query filters & pagination
  fastify.get(
    "/",
    {
      schema: {
        tags: subcontractorTags,
        summary: "List Subcontractors",
        description:
          "Retrieve subcontractors for the tenant with optional filtering by trade, active status, search term, and pagination.",
        querystring: SubcontractorQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = SubcontractorQuerySchema.parse(request.query || {});
      const page = query.page ?? 1;
      const limit = query.limit ?? 25;

      const result = await SubcontractorService.getSubcontractors(tenantId, {
        trade: query.trade,
        search: query.search,
        active: query.active,
        page,
        limit,
      });

      return sendSuccess(reply, result.data);
    },
  );

  // List distinct trades with subcontractor counts
  fastify.get(
    "/trades/list",
    {
      schema: {
        tags: subcontractorTags,
        summary: "List Subcontractor Trades",
        description:
          "Retrieve distinct trades with subcontractor counts for the tenant.",
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const result = await SubcontractorService.getTradesList(tenantId);
      return sendSuccess(reply, result.data);
    },
  );

  // List expiring insurance certificates and licenses
  fastify.get(
    "/compliance/expiring",
    {
      schema: {
        tags: subcontractorTags,
        summary: "List Expiring Compliance Items",
        description:
          "Retrieve subcontractors with insurance certificates or licenses expiring within the next 30 days.",
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const result = await SubcontractorService.getExpiringCompliance(tenantId);
      return sendSuccess(reply, result.data);
    },
  );

  // Get subcontractor by ID
  fastify.get(
    "/:id",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Get Subcontractor by ID",
        description:
          "Retrieve detailed information for a single subcontractor including recent tasks and compliance status.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getSubcontractorById(
        id,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Create new subcontractor
  fastify.post(
    "/",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Create Subcontractor",
        description:
          "Create a new subcontractor directory entry for the tenant.",
        body: CreateSubcontractorSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = CreateSubcontractorSchema.parse(request.body);

      const result = await SubcontractorService.createSubcontractor({
        ...body,
        tenantId,
      });

      if ("error" in result && result.error === "CONFLICT") {
        return sendConflict(
          reply,
          "EMAIL_CONFLICT",
          result.message || "A subcontractor with this email already exists",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  // Update subcontractor
  fastify.patch(
    "/:id",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Update Subcontractor",
        description:
          "Update an existing subcontractor profile, compliance dates, or contact details.",
        params: idParamSchema,
        body: UpdateSubcontractorSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateSubcontractorSchema.parse(request.body);

      const result = await SubcontractorService.updateSubcontractor(
        id,
        tenantId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Delete subcontractor (soft delete)
  fastify.delete(
    "/:id",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Delete Subcontractor",
        description: "Soft delete a subcontractor by ID.",
        params: idParamSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.deleteSubcontractor(
        id,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendNoContent(reply);
    },
  );

  // Enable portal access
  fastify.post(
    "/:id/portal-access",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Generate Portal Access",
        description:
          "Generate and hash a new access token allowing the subcontractor to access the vendor portal.",
        params: idParamSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.enablePortalAccess(
        id,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Disable portal access
  fastify.delete(
    "/:id/portal-access",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Revoke Portal Access",
        description:
          "Revoke vendor portal access for a subcontractor by clearing the stored credential hash.",
        params: idParamSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.disablePortalAccess(
        id,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Get subcontractor performance genome
  fastify.get(
    "/:id/genome",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Get Subcontractor Performance Genome",
        description:
          "Retrieve multidimensional performance metrics (on-time, quality, safety, compliance, financial scores) for a subcontractor.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await GenomeService.getSubcontractorGenome(id, tenantId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "SubcontractorGenome");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Recalculate subcontractor performance genome
  fastify.post(
    "/:id/genome/recalculate",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Recalculate Subcontractor Genome",
        description:
          "Trigger recalculation of the subcontractor's performance genome based on live task, inspection, safety, and CO data.",
        params: idParamSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const sub = await SubcontractorService.getSubcontractorById(id, tenantId);
      if ("error" in sub && sub.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      const result = await GenomeService.calculateSubcontractorGenome(
        tenantId,
        id,
      );

      return sendSuccess(reply, result);
    },
  );

  // Save prequalification data
  fastify.post(
    "/:id/prequalify",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Save Prequalification Data",
        description:
          "Evaluate and record subcontractor prequalification criteria (EMR, safety incidents, bonding, working capital).",
        params: idParamSchema,
        body: SubcontractorPrequalificationSchema,
      },
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = SubcontractorPrequalificationSchema.parse(request.body);

      const result = await SubcontractorService.savePrequalificationData(
        id,
        tenantId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Get prequalification status
  fastify.get(
    "/:id/prequalify",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Get Prequalification Status",
        description:
          "Retrieve prequalification score, rating, and status for a subcontractor.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getPrequalificationStatus(
        id,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Get vendor scorecard
  fastify.get(
    "/:id/scorecard",
    {
      schema: {
        tags: subcontractorTags,
        summary: "Get Vendor Scorecard",
        description:
          "Retrieve comprehensive vendor scorecard covering ratings, inspection pass rates, safety record, and compliance status.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getVendorScorecard(
        id,
        tenantId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
