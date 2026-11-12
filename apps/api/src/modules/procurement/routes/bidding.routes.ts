import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import {
  addLevelingAdjustmentBodySchema,
  adjustmentIdParamSchema,
  bidIdParamSchema,
  bidPackageIdParamSchema,
  bidPackageListQuerySchema,
  createBidPackageBodySchema,
} from "@/modules/procurement/schemas/procurement.schema.js";
import { bidPackageService } from "@/modules/procurement/services/bid-package.service.js";
import { bidLevelingService } from "@/modules/procurement/services/bid-leveling.service.js";
import {
  sendProcurementServiceError,
  setPaginationHeaders,
} from "@/modules/procurement/services/procurement.util.js";
import { requireProjectAccess, requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
} from "@/common/utils/response.util.js";

const biddingTags = ["Procurement", "Bidding"];

export const biddingRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/bid-packages",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: biddingTags,
        summary: "Get Bid Packages for a Project",
        params: projectIdParamSchema,
        querystring: bidPackageListQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = bidPackageListQuerySchema.parse(request.query ?? {});
      const tenantId = requireTenantId(request);

      const result = await bidPackageService.getBidPackages(
        tenantId,
        projectId,
        query,
      );
      if (!("data" in result)) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/bid-packages/:id",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: biddingTags,
        summary: "Get Bid Package by ID",
        params: bidPackageIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId, id } = bidPackageIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await bidPackageService.getBidPackage(
        id,
        tenantId,
        projectId,
      );
      if (!("data" in result)) {
        return sendNotFound(reply, "Bid package");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/bid-packages",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        requireProjectAccess(),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: biddingTags,
        summary: "Create Bid Package",
        params: projectIdParamSchema,
        body: createBidPackageBodySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const body = createBidPackageBodySchema.parse(request.body);
      const tenantId = requireTenantId(request);

      const result = await bidPackageService.createBidPackage(
        tenantId,
        projectId,
        body,
      );
      if (!("data" in result)) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Project",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/bid-packages/:id/leveling-matrix",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: biddingTags,
        summary: "Get Bid Leveling Matrix",
        params: bidPackageIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId, id } = bidPackageIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await bidLevelingService.getLevelingMatrix(
        id,
        tenantId,
        projectId,
      );
      if (!("data" in result)) {
        return sendNotFound(reply, "Bid package");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/bids/:bidId/adjustments",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: biddingTags,
        summary: "Add Bid Leveling Adjustment (Plug)",
        params: bidIdParamSchema,
        body: addLevelingAdjustmentBodySchema,
      },
    },
    async (request, reply) => {
      const { bidId } = bidIdParamSchema.parse(request.params);
      const body = addLevelingAdjustmentBodySchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await bidLevelingService.addAdjustment(
        bidId,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Bid",
          "Bid package item",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.delete(
    "/adjustments/:adjustmentId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: biddingTags,
        summary: "Delete Bid Leveling Adjustment",
        params: adjustmentIdParamSchema,
      },
    },
    async (request, reply) => {
      const { adjustmentId } = adjustmentIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await bidLevelingService.deleteAdjustment(
        adjustmentId,
        tenantId,
      );

      if ("error" in result && result.error) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Bid leveling adjustment",
        );
      }

      return sendNoContent(reply);
    },
  );
};
