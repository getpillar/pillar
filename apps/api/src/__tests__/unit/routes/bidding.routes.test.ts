/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { biddingRoutes } from "@/modules/procurement/routes/bidding.routes.js";
import { bidLevelingService } from "@/modules/procurement/services/bid-leveling.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    bidPackage: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    bid: {
      findFirst: vi.fn(),
    },
    bidPackageItem: {
      findFirst: vi.fn(),
    },
    bidLevelingAdjustment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    requireProjectAccess: () => async () => {},
    verifyUserProjectAccess: vi.fn().mockResolvedValue(true),
  };
});

describe("Bidding Routes & Bid Leveling (P0-4: Tenant Isolation & IDOR Protection)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockBidId = "33333333-3333-3333-3333-333333333333";
  const mockBidPackageId = "44444444-4444-4444-4444-444444444444";
  const mockItemId = "55555555-5555-5555-5555-555555555555";

  let app: any;
  let currentRole: Role | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorate("requireIdempotency", async () => {});
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(biddingRoutes, { prefix: "/bidding" });
    await app.ready();
  });

  describe("POST /bidding/bids/:bidId/adjustments (Route Level)", () => {
    it("rejects when user has insufficient role (e.g. Viewer)", async () => {
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: `/bidding/bids/${mockBidId}/adjustments`,
        payload: {
          amount: 5000,
          reason: "Scope plug for electrical rough-in",
        },
      });

      expect(res.statusCode).toBe(403);
    });

    it("returns 404 when bid is not found in caller tenant context", async () => {
      vi.mocked(prisma.bid.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: `/bidding/bids/${mockBidId}/adjustments`,
        payload: {
          amount: 5000,
          reason: "Scope plug for electrical rough-in",
        },
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.message).toContain("Bid");
      expect(prisma.bid.findFirst).toHaveBeenCalledWith({
        where: {
          id: mockBidId,
          tenantId: mockTenantId,
          bidPackage: {
            tenantId: mockTenantId,
          },
        },
        include: {
          bidPackage: {
            select: { id: true, tenantId: true, status: true },
          },
        },
      });
    });

    it("returns 404 when bidPackageItemId is not in the bid package", async () => {
      vi.mocked(prisma.bid.findFirst).mockResolvedValue({
        id: mockBidId,
        bidPackageId: mockBidPackageId,
        status: "SUBMITTED",
        bidPackage: {
          id: mockBidPackageId,
          tenantId: mockTenantId,
          status: "OPEN",
        },
      } as any);

      vi.mocked(prisma.bidPackageItem.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: `/bidding/bids/${mockBidId}/adjustments`,
        payload: {
          bidPackageItemId: mockItemId,
          amount: 1500,
          reason: "Missing labor allowance",
        },
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.message).toContain("Bid package item");
      expect(prisma.bidPackageItem.findFirst).toHaveBeenCalledWith({
        where: {
          id: mockItemId,
          tenantId: mockTenantId,
          bidPackageId: mockBidPackageId,
        },
      });
    });

    it("returns 400 when attempting to adjust a rejected bid", async () => {
      vi.mocked(prisma.bid.findFirst).mockResolvedValue({
        id: mockBidId,
        bidPackageId: mockBidPackageId,
        status: "REJECTED",
        bidPackage: {
          id: mockBidPackageId,
          tenantId: mockTenantId,
          status: "OPEN",
        },
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/bidding/bids/${mockBidId}/adjustments`,
        payload: {
          amount: 2500,
          reason: "Adjustment after rejection",
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.message).toContain("rejected");
    });

    it("successfully creates adjustment when tenant matches and item belongs to package", async () => {
      vi.mocked(prisma.bid.findFirst).mockResolvedValue({
        id: mockBidId,
        bidPackageId: mockBidPackageId,
        status: "SUBMITTED",
        bidPackage: {
          id: mockBidPackageId,
          tenantId: mockTenantId,
          status: "OPEN",
        },
      } as any);

      vi.mocked(prisma.bidPackageItem.findFirst).mockResolvedValue({
        id: mockItemId,
        bidPackageId: mockBidPackageId,
      } as any);

      const mockAdjustment = {
        id: "adj-12345",
        bidId: mockBidId,
        bidPackageItemId: mockItemId,
        amount: 3200,
        reason: "Drywall finishing plug",
        createdBy: mockUserId,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      vi.mocked(prisma.bidLevelingAdjustment.create).mockResolvedValue(
        mockAdjustment as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/bidding/bids/${mockBidId}/adjustments`,
        payload: {
          bidPackageItemId: mockItemId,
          amount: 3200,
          reason: "Drywall finishing plug",
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.id).toBe("adj-12345");
      expect(body.data.amount).toBe(3200);
      expect(prisma.bidLevelingAdjustment.create).toHaveBeenCalledWith({
        data: {
          tenantId: mockTenantId,
          bidId: mockBidId,
          bidPackageItemId: mockItemId,
          amount: 3200,
          reason: "Drywall finishing plug",
          createdBy: mockUserId,
        },
      });
    });
  });

  describe("bidLevelingService.addAdjustment (Service Direct Logic)", () => {
    it("blocks cross-tenant access when caller tenantId differs from bidPackage tenantId", async () => {
      // prisma.bid.findFirst with { bidPackage: { tenantId: mockTenantId } } returns null
      vi.mocked(prisma.bid.findFirst).mockResolvedValue(null);

      const result = await bidLevelingService.addAdjustment(
        mockBidId,
        mockTenantId,
        mockUserId,
        { amount: 1000, reason: "Unauthorized attempt" },
      );

      expect(result.error).toBe("NOT_FOUND");
      expect(result.data).toBeUndefined();
      expect(prisma.bidLevelingAdjustment.create).not.toHaveBeenCalled();
    });

    it("allows generic adjustments without bidPackageItemId", async () => {
      vi.mocked(prisma.bid.findFirst).mockResolvedValue({
        id: mockBidId,
        bidPackageId: mockBidPackageId,
        status: "UNDER_REVIEW",
        bidPackage: {
          id: mockBidPackageId,
          tenantId: mockTenantId,
          status: "OPEN",
        },
      } as any);

      vi.mocked(prisma.bidLevelingAdjustment.create).mockResolvedValue({
        id: "generic-adj",
        bidId: mockBidId,
        bidPackageItemId: null,
        amount: -500,
        reason: "Volume discount",
        createdBy: mockUserId,
      } as any);

      const result = await bidLevelingService.addAdjustment(
        mockBidId,
        mockTenantId,
        mockUserId,
        { amount: -500, reason: "Volume discount" },
      );

      expect(result.error).toBeUndefined();
      expect(result.data?.id).toBe("generic-adj");
      expect(prisma.bidPackageItem.findFirst).not.toHaveBeenCalled();
      expect(prisma.bidLevelingAdjustment.create).toHaveBeenCalledWith({
        data: {
          tenantId: mockTenantId,
          bidId: mockBidId,
          bidPackageItemId: null,
          amount: -500,
          reason: "Volume discount",
          createdBy: mockUserId,
        },
      });
    });
  });

  describe("GET /bidding/projects/:projectId/bid-packages & /:id", () => {
    const mockProjectId = "66666666-6666-6666-6666-666666666666";
    const mockAdjustmentId = "77777777-7777-7777-7777-777777777777";

    it("lists bid packages with pagination headers", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: mockProjectId,
      } as any);
      vi.mocked(prisma.bidPackage.findMany).mockResolvedValue([
        {
          id: mockBidPackageId,
          title: "MEP Package",
          projectId: mockProjectId,
        },
      ] as any);
      vi.mocked(prisma.bidPackage.count).mockResolvedValue(1);

      const res = await app.inject({
        method: "GET",
        url: `/bidding/projects/${mockProjectId}/bid-packages?page=1&limit=10`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["x-total-count"]).toBe("1");
      expect(res.headers["x-page"]).toBe("1");
      expect(res.headers["x-limit"]).toBe("10");
      expect(res.headers["x-total-pages"]).toBe("1");
      expect(res.json().data).toHaveLength(1);
    });

    it("fetches single bid package for project via GET /bidding/projects/:projectId/bid-packages/:id", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: mockProjectId,
      } as any);
      vi.mocked(prisma.bidPackage.findFirst).mockResolvedValue({
        id: mockBidPackageId,
        projectId: mockProjectId,
        title: "Concrete Package",
        items: [],
        bids: [],
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/bidding/projects/${mockProjectId}/bid-packages/${mockBidPackageId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.id).toBe(mockBidPackageId);
    });

    it("returns 404 when bid package does not exist in project", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: mockProjectId,
      } as any);
      vi.mocked(prisma.bidPackage.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "GET",
        url: `/bidding/projects/${mockProjectId}/bid-packages/${mockBidPackageId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("restricts DELETE /bidding/adjustments/:adjustmentId to Owner and Admin", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/bidding/adjustments/${mockAdjustmentId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("allows Admin to delete leveling adjustment and returns 204", async () => {
      currentRole = Role.Admin;
      vi.mocked(prisma.bidLevelingAdjustment.findFirst).mockResolvedValue({
        id: mockAdjustmentId,
        bid: {
          status: "SUBMITTED",
          bidPackage: { id: mockBidPackageId, status: "OPEN" },
        },
      } as any);
      vi.mocked(prisma.bidLevelingAdjustment.deleteMany).mockResolvedValue({
        count: 1,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/bidding/adjustments/${mockAdjustmentId}`,
      });

      expect(res.statusCode).toBe(204);
    });
  });
});
