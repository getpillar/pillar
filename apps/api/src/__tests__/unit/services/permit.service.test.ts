/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import * as PermitService from "@/modules/permits/services/permit.service.js";

const mockTenantId = "11111111-1111-1111-1111-111111111111";
const mockProjectId = "22222222-2222-2222-2222-222222222222";
const mockPermitId = "33333333-3333-3333-3333-333333333333";

vi.mock("@pillar/database", () => ({
  prisma: {
    permit: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
  },
}));

describe("Permit Service — Lifecycle, Filtering & Tenant Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectPermits", () => {
    it("returns paginated enriched permits with expiry status metrics", async () => {
      const futureSoon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);

      (prisma.permit.findMany as any).mockResolvedValue([
        {
          id: mockPermitId,
          tenantId: mockTenantId,
          projectId: mockProjectId,
          permitType: "Building Permit",
          status: "approved",
          expiresAt: futureSoon,
          reminderDays: 30,
        },
        {
          id: "44444444-4444-4444-4444-444444444444",
          tenantId: mockTenantId,
          projectId: mockProjectId,
          permitType: "Electrical Permit",
          status: "approved",
          expiresAt: pastDate,
          reminderDays: 30,
        },
      ]);
      (prisma.permit.count as any).mockResolvedValue(2);

      const result = await PermitService.getProjectPermits(
        mockProjectId,
        mockTenantId,
        {
          page: 1,
          limit: 10,
          status: "approved",
          search: "Permit",
        },
      );

      expect(result.pagination).toEqual({
        total: 2,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      expect(result.data).toHaveLength(2);
      expect(result.data[0]?.isExpiringSoon).toBe(true);
      expect(result.data[0]?.isExpired).toBe(false);
      expect(result.data[1]?.isExpired).toBe(true);
      expect(result.data[1]?.isExpiringSoon).toBe(false);

      expect(prisma.permit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: mockProjectId,
            tenantId: mockTenantId,
            deletedAt: null,
            status: "approved",
            OR: expect.any(Array),
          }),
          skip: 0,
          take: 10,
        }),
      );
    });

    it("clamps limit to max 100 and page to min 1", async () => {
      (prisma.permit.findMany as any).mockResolvedValue([]);
      (prisma.permit.count as any).mockResolvedValue(0);

      const result = await PermitService.getProjectPermits(
        mockProjectId,
        mockTenantId,
        {
          page: -2,
          limit: 500,
          permitType: "Plumbing",
        },
      );

      expect(result.pagination).toEqual({
        total: 0,
        page: 1,
        limit: 100,
        totalPages: 0,
      });
      expect(prisma.permit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            permitType: "Plumbing",
          }),
          skip: 0,
          take: 100,
        }),
      );
    });
  });

  describe("getPermitById", () => {
    it("returns NOT_FOUND when permit is missing or belongs to another tenant", async () => {
      (prisma.permit.findFirst as any).mockResolvedValue(null);

      const result = await PermitService.getPermitById(
        mockPermitId,
        mockTenantId,
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.permit.findFirst).toHaveBeenCalledWith({
        where: { id: mockPermitId, tenantId: mockTenantId, deletedAt: null },
        include: { project: { select: { id: true, name: true } } },
      });
    });

    it("returns permit with null daysToExpiry when expiresAt is absent", async () => {
      (prisma.permit.findFirst as any).mockResolvedValue({
        id: mockPermitId,
        tenantId: mockTenantId,
        permitType: "Demolition",
        expiresAt: null,
        reminderDays: 30,
        project: { id: mockProjectId, name: "Tower A" },
      });

      const result = await PermitService.getPermitById(
        mockPermitId,
        mockTenantId,
      );

      expect(result.error).toBeUndefined();
      expect(result.data).toMatchObject({
        id: mockPermitId,
        daysToExpiry: null,
        isExpired: false,
        isExpiringSoon: false,
      });
    });
  });

  describe("createPermit", () => {
    it("returns PROJECT_NOT_FOUND when project is not accessible by tenant", async () => {
      (prisma.project.findFirst as any).mockResolvedValue(null);

      const result = await PermitService.createPermit({
        tenantId: mockTenantId,
        projectId: mockProjectId,
        permitType: "Building Permit",
      });

      expect(result).toEqual({ error: "PROJECT_NOT_FOUND" });
      expect(prisma.permit.create).not.toHaveBeenCalled();
    });

    it("creates permit with defaults and normalized optional fields", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: mockProjectId,
      });
      const created = {
        id: mockPermitId,
        tenantId: mockTenantId,
        projectId: mockProjectId,
        permitType: "Building Permit",
        reminderDays: 30,
      };
      (prisma.permit.create as any).mockResolvedValue(created);

      const result = await PermitService.createPermit({
        tenantId: mockTenantId,
        projectId: mockProjectId,
        permitType: "Building Permit",
        fees: 0,
        applicationUrl: "",
        expiresAt: "2027-06-01T00:00:00.000Z",
      });

      expect(result).toEqual({ data: created });
      expect(prisma.permit.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: mockTenantId,
          projectId: mockProjectId,
          permitType: "Building Permit",
          fees: 0,
          applicationUrl: undefined,
          reminderDays: 30,
          expiresAt: new Date("2027-06-01T00:00:00.000Z"),
        }),
      });
    });
  });

  describe("updatePermit", () => {
    it("returns NOT_FOUND when updateMany affects zero rows", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 0 });

      const result = await PermitService.updatePermit(
        mockPermitId,
        mockTenantId,
        { notes: "Revised" },
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.permit.findFirst).not.toHaveBeenCalled();
    });

    it("sets reviewStarted when transitioning to under_review and clears empty URLs", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 1 });
      const updated = {
        id: mockPermitId,
        status: "under_review",
        applicationUrl: null,
      };
      (prisma.permit.findFirst as any).mockResolvedValue(updated);

      const result = await PermitService.updatePermit(
        mockPermitId,
        mockTenantId,
        {
          status: "under_review",
          applicationUrl: "",
          approvalUrl: "https://city.gov/permits/123",
        },
      );

      expect(result).toEqual({ data: updated });
      expect(prisma.permit.updateMany).toHaveBeenCalledWith({
        where: { id: mockPermitId, tenantId: mockTenantId, deletedAt: null },
        data: expect.objectContaining({
          status: "under_review",
          reviewStarted: expect.any(Date),
          applicationUrl: null,
          approvalUrl: "https://city.gov/permits/123",
        }),
      });
    });
  });

  describe("submitPermit", () => {
    it("returns INVALID_STATE when permit is not pending or not found", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 0 });

      const result = await PermitService.submitPermit(
        mockPermitId,
        mockTenantId,
      );

      expect(result).toEqual({ error: "INVALID_STATE" });
      expect(prisma.permit.updateMany).toHaveBeenCalledWith({
        where: {
          id: mockPermitId,
          tenantId: mockTenantId,
          status: "pending",
          deletedAt: null,
        },
        data: { status: "submitted", submittedAt: expect.any(Date) },
      });
    });

    it("transitions pending permit to submitted and returns updated record", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 1 });
      const updated = { id: mockPermitId, status: "submitted" };
      (prisma.permit.findFirst as any).mockResolvedValue(updated);

      const result = await PermitService.submitPermit(
        mockPermitId,
        mockTenantId,
      );

      expect(result).toEqual({ data: updated });
    });
  });

  describe("approvePermit", () => {
    it("returns INVALID_STATE when permit is neither submitted nor under_review", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 0 });

      const result = await PermitService.approvePermit(
        mockPermitId,
        mockTenantId,
        { permitNumber: "BP-999" },
      );

      expect(result).toEqual({ error: "INVALID_STATE" });
      expect(prisma.permit.updateMany).toHaveBeenCalledWith({
        where: {
          id: mockPermitId,
          tenantId: mockTenantId,
          status: { in: ["submitted", "under_review"] },
          deletedAt: null,
        },
        data: expect.objectContaining({
          status: "approved",
          approvedAt: expect.any(Date),
          permitNumber: "BP-999",
        }),
      });
    });

    it("approves permit and records permitNumber and expiresAt", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 1 });
      const approved = {
        id: mockPermitId,
        status: "approved",
        permitNumber: "BP-999",
      };
      (prisma.permit.findFirst as any).mockResolvedValue(approved);

      const result = await PermitService.approvePermit(
        mockPermitId,
        mockTenantId,
        {
          permitNumber: "BP-999",
          expiresAt: "2028-01-01T00:00:00.000Z",
        },
      );

      expect(result).toEqual({ data: approved });
      expect(prisma.permit.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            expiresAt: new Date("2028-01-01T00:00:00.000Z"),
          }),
        }),
      );
    });
  });

  describe("deletePermit", () => {
    it("returns NOT_FOUND when no matching non-deleted permit exists", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 0 });

      const result = await PermitService.deletePermit(
        mockPermitId,
        mockTenantId,
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("soft-deletes permit scoped by tenantId and returns data true", async () => {
      (prisma.permit.updateMany as any).mockResolvedValue({ count: 1 });

      const result = await PermitService.deletePermit(
        mockPermitId,
        mockTenantId,
      );

      expect(result).toEqual({ data: true });
      expect(prisma.permit.updateMany).toHaveBeenCalledWith({
        where: { id: mockPermitId, tenantId: mockTenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });
  });

  describe("getExpiringPermits", () => {
    it("queries approved permits expiring within clamped days window and paginates results", async () => {
      const expiresSoon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      (prisma.permit.findMany as any).mockResolvedValue([
        {
          id: mockPermitId,
          status: "approved",
          expiresAt: expiresSoon,
          reminderDays: 30,
          project: { id: mockProjectId, name: "Harbor Point" },
        },
      ]);
      (prisma.permit.count as any).mockResolvedValue(1);

      const result = await PermitService.getExpiringPermits(mockTenantId, {
        days: 90,
        page: 1,
        limit: 25,
      });

      expect(result.pagination).toEqual({
        total: 1,
        page: 1,
        limit: 25,
        totalPages: 1,
      });
      expect(result.data[0]?.isExpiringSoon).toBe(true);
      expect(prisma.permit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tenantId: mockTenantId,
            status: "approved",
            expiresAt: { lte: expect.any(Date) },
            deletedAt: null,
          },
          skip: 0,
          take: 25,
        }),
      );
    });
  });
});
