import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { bidPackageService, type CreateBidPackageData } from "../services/bid-package.service.js";
import { bidLevelingService, type AddAdjustmentData } from "../services/bid-leveling.service.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

export const biddingRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/bid-packages",
    {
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
      const tenantId = request.tenantId!;

      const packages = await bidPackageService.getBidPackages(tenantId, projectId);
      return reply.send({ success: true, data: packages });
    }
  );

  fastify.post(
    "/projects/:projectId/bid-packages",
    {
      preHandler: [requireTenant, requireUser],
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
          items: z.array(
            z.object({
              description: z.string(),
              estimatedQuantity: z.number().optional(),
              unit: z.string().optional(),
            })
          ).min(1),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = request.tenantId!;

      const pkg = await bidPackageService.createBidPackage(tenantId, projectId, request.body as CreateBidPackageData);
      return reply.send({ success: true, data: pkg });
    }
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
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;

      const matrix = await bidLevelingService.getLevelingMatrix(id, tenantId);
      if (!matrix) {
        return reply.status(404).send({ success: false, error: "Bid package not found" });
      }

      return reply.send({ success: true, data: matrix });
    }
  );

  fastify.post(
    "/bids/:bidId/adjustments",
    {
      preHandler: [requireTenant, requireUser],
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
      const userId = request.userId!;

      const adjustment = await bidLevelingService.addAdjustment(bidId, userId, request.body as AddAdjustmentData);
      return reply.send({ success: true, data: adjustment });
    }
  );
};
