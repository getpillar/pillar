import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@pillar/database";
import * as VendorService from "@/modules/procurement/services/vendor.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    vendor: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    purchaseOrder: {
      count: vi.fn(),
    },
  },
}));

describe("VendorService (Hardened)", () => {
  const tenantId = "tenant-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getVendors", () => {
    it("defaults to active non-deleted vendors and returns bounded pagination", async () => {
      vi.mocked(prisma.vendor.findMany).mockResolvedValue([
        { id: "v-1", companyName: "Acme Steel" },
      ] as never);
      vi.mocked(prisma.vendor.count).mockResolvedValue(42 as never);

      const res = await VendorService.getVendors(tenantId, {
        search: "Acme",
        category: "steel",
        page: 2,
        limit: 250,
      });

      expect(prisma.vendor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tenantId,
            deletedAt: null,
            isActive: true,
            category: "steel",
            OR: [
              { companyName: { contains: "Acme", mode: "insensitive" } },
              { contactName: { contains: "Acme", mode: "insensitive" } },
              { email: { contains: "Acme", mode: "insensitive" } },
            ],
          },
          skip: 100,
          take: 100,
        }),
      );
      expect(res.pagination).toEqual({
        total: 42,
        page: 2,
        limit: 100,
        totalPages: 1,
      });
    });

    it("supports includeInactive and explicit isActive filter", async () => {
      vi.mocked(prisma.vendor.findMany).mockResolvedValue([]);
      vi.mocked(prisma.vendor.count).mockResolvedValue(0 as never);

      await VendorService.getVendors(tenantId, { includeInactive: true });
      expect(prisma.vendor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId, deletedAt: null },
        }),
      );

      await VendorService.getVendors(tenantId, { isActive: false });
      expect(prisma.vendor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId, deletedAt: null, isActive: false },
        }),
      );
    });
  });

  describe("getVendorById", () => {
    it("returns NOT_FOUND when vendor is missing or soft-deleted", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue(null);

      const res = await VendorService.getVendorById("v-missing", tenantId);

      expect(res).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("createVendor", () => {
    it("returns CONFLICT when duplicate email exists case-insensitively or P2002 occurs", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValueOnce({
        id: "v-existing",
      } as never);

      const duplicate = await VendorService.createVendor({
        tenantId,
        companyName: "Dup Supply",
        email: "AP@Dup.com",
        paymentTerms: "net_30",
        isActive: true,
      });

      expect(duplicate).toEqual({
        error: "CONFLICT",
        message: "Vendor with this email already exists",
      });
      expect(prisma.vendor.create).not.toHaveBeenCalled();

      vi.mocked(prisma.vendor.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.vendor.create).mockRejectedValueOnce({ code: "P2002" });

      const raceConflict = await VendorService.createVendor({
        tenantId,
        companyName: "Race Supply",
        email: "race@dup.com",
        paymentTerms: "net_30",
        isActive: true,
      });

      expect(raceConflict).toEqual({
        error: "CONFLICT",
        message: "Vendor with this email already exists",
      });
    });

    it("whitelists fields and trims companyName & email on creation", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.vendor.create).mockResolvedValue({
        id: "v-1",
        companyName: "Concrete Pros",
      } as never);

      const payload = {
        tenantId,
        companyName: "  Concrete Pros  ",
        email: "   ",
        paymentTerms: "net_45",
        isActive: true,
        overallScore: 99,
      };

      const res = await VendorService.createVendor(payload as never);

      expect("data" in res).toBe(true);
      expect(prisma.vendor.create).toHaveBeenCalledWith({
        data: {
          tenantId,
          companyName: "Concrete Pros",
          contactName: null,
          email: null,
          phone: null,
          address: null,
          category: null,
          taxId: null,
          paymentTerms: "net_45",
          notes: null,
          isActive: true,
        },
      });
    });
  });

  describe("updateVendor", () => {
    it("checks duplicate email excluding self and updates with tenant + deletedAt scope", async () => {
      vi.mocked(prisma.vendor.findFirst)
        .mockResolvedValueOnce({ id: "v-1", tenantId } as never)
        .mockResolvedValueOnce({ id: "v-2" } as never);

      const emailConflict = await VendorService.updateVendor("v-1", tenantId, {
        email: "taken@acme.com",
      });

      expect(emailConflict).toEqual({
        error: "CONFLICT",
        message: "Vendor with this email already exists",
      });

      vi.mocked(prisma.vendor.findFirst)
        .mockResolvedValueOnce({ id: "v-1", tenantId } as never)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: "v-1",
          companyName: "Updated Co",
          email: "new@acme.com",
        } as never);
      vi.mocked(prisma.vendor.updateMany).mockResolvedValue({ count: 1 });

      const updated = await VendorService.updateVendor("v-1", tenantId, {
        companyName: " Updated Co ",
        email: " new@acme.com ",
      });

      expect(prisma.vendor.updateMany).toHaveBeenCalledWith({
        where: { id: "v-1", tenantId, deletedAt: null },
        data: { companyName: "Updated Co", email: "new@acme.com" },
      });
      expect("data" in updated && updated.data?.companyName).toBe("Updated Co");
    });
  });

  describe("deleteVendor", () => {
    it("blocks deletion when vendor has non-terminal purchase orders", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: "v-1",
      } as never);
      vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(2 as never);

      const res = await VendorService.deleteVendor("v-1", tenantId);

      expect(res).toEqual({
        error: "CONFLICT",
        message: "Cannot delete vendor with active purchase orders",
      });
      expect(prisma.vendor.updateMany).not.toHaveBeenCalled();
    });

    it("soft-deletes vendor when all purchase orders are terminal", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: "v-1",
      } as never);
      vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0 as never);
      vi.mocked(prisma.vendor.updateMany).mockResolvedValue({ count: 1 });

      const res = await VendorService.deleteVendor("v-1", tenantId);

      expect(prisma.purchaseOrder.count).toHaveBeenCalledWith({
        where: {
          tenantId,
          vendorId: "v-1",
          deletedAt: null,
          status: { notIn: ["closed", "void"] },
        },
      });
      expect(prisma.vendor.updateMany).toHaveBeenCalledWith({
        where: { id: "v-1", tenantId, deletedAt: null },
        data: { isActive: false, deletedAt: expect.any(Date) },
      });
      expect(res).toEqual({ data: true });
    });
  });
});
