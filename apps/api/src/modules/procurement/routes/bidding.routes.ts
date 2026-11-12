import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  bidPackageService,
  type CreateBidPackageData,
} from "@/modules/procurement/services/bid-package.service.js";
import {
  bidLevelingService,
  type AddAdjustmentData,
} from "@/modules/procurement/services/bid-leveling.service.js";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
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
  sendBadRequest,
} from "@/common/utils/response.util.js";

export const biddingRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/bid-packages",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Procurement", "Bidding"],
        summary: "Get Bid Packages for a Project",
        params: z.object({
          projectId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await bidPackageService.getBidPackages(
        tenantId,
        projectId,
      );
      if (!("data" in result)) {
        return sendNotFound(reply, "Project");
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
      ],
      schema: {
        tags: ["Procurement", "Bidding"],
        summary: "Create Bid Package",
        params: z.object({
          projectId: z.string().uuid(),
        }),
        body: z.object({
          title: z.string(),
          scopeOfWork: z.string().optional(),
          dueDate: z.string().optional(),
          items: z
            .array(
              z.object({
                description: z.string(),
                estimatedQuantity: z.number().optional(),
                unit: z.string().optional(),
              }),
            )
            .min(1),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await bidPackageService.createBidPackage(
        tenantId,
        projectId,
        request.body as CreateBidPackageData,
      );
      if (!("data" in result)) {
        if (result.error === "BAD_REQUEST") {
          return sendBadRequest(reply, "BAD_REQUEST", result.message);
        }
        return sendNotFound(reply, "Project");
      }
      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/bid-packages/:id/leveling-matrix",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Procurement", "Bidding"],
        summary: "Get Bid Leveling Matrix",
        params: z.object({
          projectId: z.string().uuid(),
          id: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      const { projectId, id } = request.params as {
        projectId: string;
        id: string;
      };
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
      ],
      schema: {
        tags: ["Procurement", "Bidding"],
        summary: "Add Bid Leveling Adjustment (Plug)",
        params: z.object({
          bidId: z.string().uuid(),
        }),
        body: z.object({
          bidPackageItemId: z.string().uuid().optional(),
          amount: z.number(),
          reason: z.string(),
        }),
      },
    },
    async (request, reply) => {
      const { bidId } = request.params as { bidId: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await bidLevelingService.addAdjustment(
        bidId,
        tenantId,
        userId,
        request.body as AddAdjustmentData,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Bid");
      }

      if (result.error === "ITEM_NOT_FOUND") {
        return sendNotFound(reply, "Bid package item");
      }

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", result.message);
      }

      return sendCreated(reply, result.data);
    },
  );
};
