/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import * as CustomerService from "@/modules/portals/services/customer.service.js";
import * as argon2 from "argon2";

vi.mock("@pillar/database", () => ({
  prisma: {
    customerAccount: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    constructionMilestone: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("argon2", () => ({
  verify: vi.fn(),
  hash: vi.fn(),
}));

describe("Customer Service — Profile & Authentication", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const customerId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getCurrentCustomer", () => {
    it("returns NOT_FOUND when customer does not exist or is inactive", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue(null);

      const result = await CustomerService.getCurrentCustomer(
        tenantId,
        customerId,
      );

      expect(result).toEqual({
        error: "NOT_FOUND",
        message: "Customer not found",
      });
      expect(prisma.customerAccount.findFirst).toHaveBeenCalledWith({
        where: {
          id: customerId,
          tenantId,
          isActive: true,
        },
        include: {
          tenant: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      });
    });

    it("returns formatted CustomerProfile when active customer is found", async () => {
      const mockCreatedAt = new Date("2026-01-01T00:00:00Z");
      const mockUpdatedAt = new Date("2026-01-02T00:00:00Z");
      const mockLastLoginAt = new Date("2026-01-03T00:00:00Z");

      const mockDbCustomer = {
        id: customerId,
        tenantId,
        email: "customer@example.com",
        firstName: "Jane",
        lastName: "Doe",
        phone: "+1-555-123-4567",
        profilePicture: "https://example.com/photo.jpg",
        isActive: true,
        lastLoginAt: mockLastLoginAt,
        createdAt: mockCreatedAt,
        updatedAt: mockUpdatedAt,
        tenant: {
          id: tenantId,
          name: "Apex Builders",
          slug: "apex-builders",
        },
      };

      (prisma.customerAccount.findFirst as any).mockResolvedValue(
        mockDbCustomer,
      );

      const result = await CustomerService.getCurrentCustomer(
        tenantId,
        customerId,
      );

      expect(result.error).toBeUndefined();
      expect(result.data).toEqual({
        id: customerId,
        email: "customer@example.com",
        firstName: "Jane",
        lastName: "Doe",
        phone: "+1-555-123-4567",
        profilePicture: "https://example.com/photo.jpg",
        tenantId,
        tenantName: "Apex Builders",
        tenantSlug: "apex-builders",
        isActive: true,
        lastLoginAt: mockLastLoginAt,
        createdAt: mockCreatedAt,
        updatedAt: mockUpdatedAt,
      });
    });
  });

  describe("login", () => {
    it("returns UNAUTHORIZED when customer account not found, inactive, or soft-deleted", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue(null);
      const signJwt = vi.fn();

      const result = await CustomerService.login(
        tenantId,
        { email: "missing@example.com", password: "Password123!" },
        signJwt,
      );

      expect(result.error).toBe("UNAUTHORIZED");
      expect(prisma.customerAccount.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId,
          email: "missing@example.com",
          deletedAt: null,
        },
      });
      expect(signJwt).not.toHaveBeenCalled();
    });

    it("returns UNAUTHORIZED when password hash does not match", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: customerId,
        tenantId,
        email: "customer@example.com",
        passwordHash: "stored_hash",
        isActive: true,
      });
      (argon2.verify as any).mockResolvedValue(false);
      const signJwt = vi.fn();

      const result = await CustomerService.login(
        tenantId,
        { email: "customer@example.com", password: "WrongPassword" },
        signJwt,
      );

      expect(result.error).toBe("UNAUTHORIZED");
      expect(signJwt).not.toHaveBeenCalled();
    });

    it("updates lastLoginAt and generates customer JWT on successful authentication", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: customerId,
        tenantId,
        email: "customer@example.com",
        passwordHash: "stored_hash",
        isActive: true,
      });
      (argon2.verify as any).mockResolvedValue(true);
      (prisma.customerAccount.update as any).mockResolvedValue({});
      const signJwt = vi.fn().mockReturnValue("signed-jwt-token");

      const result = await CustomerService.login(
        tenantId,
        { email: "customer@example.com", password: "CorrectPassword123!" },
        signJwt,
      );

      expect(result.error).toBeUndefined();
      expect(result.data?.token).toBe("signed-jwt-token");
      expect(prisma.customerAccount.update).toHaveBeenCalledWith({
        where: { id: customerId },
        data: expect.objectContaining({ lastLoginAt: expect.any(Date) }),
      });
      expect(signJwt).toHaveBeenCalledWith(
        {
          sub: customerId,
          tenantId,
          type: "customer",
        },
        { expiresIn: "7d" },
      );
    });
  });

  describe("register", () => {
    it("returns CONFLICT when active customer email already exists in tenant", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: "existing-id",
      });

      const result = await CustomerService.register(tenantId, {
        email: "existing@example.com",
        password: "Password123!",
        firstName: "John",
        lastName: "Smith",
      });

      expect(result.error).toBe("CONFLICT");
      expect(prisma.customerAccount.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId,
          email: "existing@example.com",
          deletedAt: null,
        },
      });
      expect(prisma.customerAccount.create).not.toHaveBeenCalled();
    });

    it("hashes password and creates customer account", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue(null);
      (argon2.hash as any).mockResolvedValue("hashed_password");
      (prisma.customerAccount.create as any).mockResolvedValue({
        id: "new-customer-id",
        tenantId,
        email: "new@example.com",
        firstName: "John",
        lastName: "Smith",
      });

      const result = await CustomerService.register(tenantId, {
        email: "New@Example.com",
        password: "Password123!",
        firstName: "John",
        lastName: "Smith",
      });

      expect(result.error).toBeUndefined();
      expect(result.data?.id).toBe("new-customer-id");
      expect(argon2.hash).toHaveBeenCalledWith("Password123!");
      expect(prisma.customerAccount.create).toHaveBeenCalledWith({
        data: {
          tenantId,
          email: "new@example.com",
          passwordHash: "hashed_password",
          firstName: "John",
          lastName: "Smith",
          phone: undefined,
        },
      });
    });
  });

  describe("getDashboardData", () => {
    it("excludes soft-deleted bookings when assembling active bookings", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: customerId,
        firstName: "Jane",
        lastName: "Doe",
        email: "customer@example.com",
        customerBookings: [
          {
            id: "cb-active",
            bookingId: "booking-1",
            deletedAt: null,
            booking: {
              id: "booking-1",
              status: "booked",
              deletedAt: null,
              agreementValue: 500000,
              bookingDate: new Date("2026-01-10T00:00:00Z"),
              unit: {
                unitNumber: "A-101",
                floor: { tower: { projectId: "proj-1" } },
              },
            },
          },
          {
            id: "cb-deleted",
            bookingId: "booking-2",
            deletedAt: new Date("2026-02-01T00:00:00Z"),
            booking: {
              id: "booking-2",
              status: "booked",
              deletedAt: null,
              agreementValue: 400000,
              bookingDate: new Date("2026-01-12T00:00:00Z"),
              unit: {
                unitNumber: "A-102",
                floor: { tower: { projectId: "proj-2" } },
              },
            },
          },
        ],
      });
      (prisma.constructionMilestone.findMany as any).mockResolvedValue([]);

      const result = await CustomerService.getDashboardData(
        tenantId,
        customerId,
      );

      expect(prisma.customerAccount.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: customerId, tenantId, deletedAt: null },
        }),
      );
      expect(result.error).toBeUndefined();
      expect(result.data?.bookings).toHaveLength(1);
      expect(result.data?.bookings[0]?.id).toBe("booking-1");
    });
  });
});
