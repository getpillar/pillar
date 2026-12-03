/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  assertTenantSeatLimit,
  createInvitation,
  acceptInvitation,
} from "@/modules/invitations/services/invitation.service.js";
import { registerUser } from "@/modules/auth/services/auth.service.js";
import { BadRequestError } from "@/common/errors.js";
import { PlanTier, SubscriptionStatus, Role } from "@pillar/shared";

const { mockTx } = vi.hoisted(() => {
  return {
    mockTx: {
      user: {
        create: vi.fn(),
      },
      tenant: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      tenantMembership: {
        create: vi.fn(),
        count: vi.fn(),
        findUnique: vi.fn(),
      },
      invitation: {
        update: vi.fn(),
      },
      subscription: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    },
  };
});

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      tenant: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      tenantMembership: {
        count: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      invitation: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      subscription: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      refreshToken: {
        create: vi.fn(),
      },
    },
    tenantContext: {
      getStore: vi.fn().mockReturnValue(undefined),
      run: vi.fn((_ctx: unknown, callback: () => unknown) => callback()),
    },
    withSystemRlsBypass: vi.fn((callback: () => unknown) => callback()),
    runInTransaction: vi
      .fn()
      .mockImplementation(async (callback: (tx: any) => Promise<unknown>) => {
        return callback(mockTx);
      }),
  };
});

vi.mock("@/common/utils/token.util.js", () => ({
  hashToken: vi.fn().mockImplementation((t: string) => `hashed_${t}`),
  issueRefreshToken: vi.fn().mockResolvedValue("mock-refresh-token"),
}));

vi.mock("argon2", () => ({
  hash: vi.fn().mockResolvedValue("$argon2id$mockedhash"),
  verify: vi.fn().mockResolvedValue(true),
}));

import { prisma } from "@pillar/database";
import * as argon2 from "argon2";

describe("Track 2.4 — Tenant Seat Limit Enforcement", () => {
  const tenantId = "tenant-test-uuid";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("assertTenantSeatLimit", () => {
    it("uses default limit of 3 when tenant has no subscription row and allows access below limit", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue(null as any);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(2);

      const result = await assertTenantSeatLimit(tenantId);
      expect(result).toEqual({ allowedSeats: 3, activeMemberCount: 2 });
    });

    it("throws BadRequestError with SEAT_LIMIT_REACHED when default limit of 3 is reached", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue(null as any);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(3);

      await expect(assertTenantSeatLimit(tenantId)).rejects.toThrow(
        BadRequestError,
      );
      await expect(assertTenantSeatLimit(tenantId)).rejects.toMatchObject({
        code: "SEAT_LIMIT_REACHED",
        statusCode: 400,
      });
    });

    it("respects custom seatLimit from subscription", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId,
        seatLimit: 15,
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.ACTIVE,
      } as any);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(14);

      const result = await assertTenantSeatLimit(tenantId);
      expect(result).toEqual({ allowedSeats: 15, activeMemberCount: 14 });
    });

    it("throws SEAT_LIMIT_REACHED when custom seatLimit is reached or exceeded", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId,
        seatLimit: 15,
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.ACTIVE,
      } as any);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(15);

      await expect(assertTenantSeatLimit(tenantId)).rejects.toThrow(
        BadRequestError,
      );
    });

    it("supports custom transaction client tx", async () => {
      mockTx.subscription.findUnique.mockResolvedValue({
        id: "sub-tx",
        tenantId,
        seatLimit: 5,
      } as any);
      mockTx.tenantMembership.count.mockResolvedValue(5);

      await expect(
        assertTenantSeatLimit(tenantId, mockTx as any),
      ).rejects.toThrow(BadRequestError);
      expect(mockTx.tenantMembership.count).toHaveBeenCalledWith({
        where: { tenantId },
      });
    });
  });

  describe("createInvitation (Seat Limit Guard)", () => {
    it("returns SEAT_LIMIT_REACHED error if tenant has reached capacity", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        seatLimit: 3,
      } as any);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(3);

      const result = await createInvitation(tenantId, "user-admin", {
        email: "newmember@example.com",
        role: Role.Member,
      });

      expect(result).toEqual({
        error: "SEAT_LIMIT_REACHED",
        message: expect.stringContaining("Tenant seat limit (3) reached"),
      });
      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it("creates invitation successfully when under seat limit", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        seatLimit: 3,
      } as any);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(2);
      vi.mocked(prisma.invitation.create).mockResolvedValue({
        id: "inv-123",
        email: "newmember@example.com",
        role: "member",
        expiresAt: new Date(),
        createdAt: new Date(),
        tenant: { name: "Acme Corp" },
      } as any);

      const result = await createInvitation(tenantId, "user-admin", {
        email: "newmember@example.com",
        role: Role.Member,
      });

      expect(result.data).toBeDefined();
      expect(result.data?.email).toBe("newmember@example.com");
      expect(prisma.invitation.create).toHaveBeenCalled();
    });
  });

  describe("acceptInvitation (Seat Limit Guard in Transaction)", () => {
    const mockToken = "invite-token-abc";
    const mockJwtSign = vi.fn().mockReturnValue("jwt-token-123");

    it("returns SEAT_LIMIT_REACHED when new member attempts to accept but tenant has reached limit", async () => {
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue({
        id: "inv-1",
        tenantId,
        email: "newuser@example.com",
        role: "member",
        token: "hashed_invite-token-abc",
        expiresAt: new Date(Date.now() + 86400000),
      } as any);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-new",
        email: "newuser@example.com",
        name: "New User",
      } as any);

      mockTx.tenantMembership.findUnique.mockResolvedValue(null); // Not existing member
      mockTx.subscription.findUnique.mockResolvedValue({
        seatLimit: 3,
      } as any);
      mockTx.tenantMembership.count.mockResolvedValue(3); // Capacity reached

      const result = await acceptInvitation(
        mockToken,
        { name: "New User", password: "Password123!" },
        mockJwtSign,
      );

      expect(result).toEqual({
        error: "SEAT_LIMIT_REACHED",
        message: expect.stringContaining("Tenant seat limit (3) reached"),
      });
      expect(mockTx.tenantMembership.create).not.toHaveBeenCalled();
      expect(mockTx.invitation.update).not.toHaveBeenCalled();
    });

    it("allows existing member to accept invite without hitting seat limit check", async () => {
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue({
        id: "inv-1",
        tenantId,
        email: "existing@example.com",
        role: "admin",
        token: "hashed_invite-token-abc",
        expiresAt: new Date(Date.now() + 86400000),
      } as any);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-existing",
        email: "existing@example.com",
        name: "Existing User",
      } as any);

      mockTx.tenantMembership.findUnique.mockResolvedValue({
        id: "mem-1",
        tenantId,
        userId: "user-existing",
      } as any); // Already a member!
      mockTx.invitation.update.mockResolvedValue({} as any);

      const result = await acceptInvitation(
        mockToken,
        { name: "Existing User", password: "Password123!" },
        mockJwtSign,
      );

      expect(result.data).toBeDefined();
      expect(mockTx.tenantMembership.count).not.toHaveBeenCalled();
      expect(mockTx.tenantMembership.create).not.toHaveBeenCalled();
      expect(mockTx.invitation.update).toHaveBeenCalled();
    });

    it("successfully creates membership and completes accept when seats are available", async () => {
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue({
        id: "inv-1",
        tenantId,
        email: "new@example.com",
        role: "member",
        token: "hashed_invite-token-abc",
        expiresAt: new Date(Date.now() + 86400000),
      } as any);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-new",
        email: "new@example.com",
        name: "New User",
      } as any);

      mockTx.tenantMembership.findUnique.mockResolvedValue(null);
      mockTx.subscription.findUnique.mockResolvedValue({
        seatLimit: 5,
      } as any);
      mockTx.tenantMembership.count.mockResolvedValue(2);
      mockTx.tenantMembership.create.mockResolvedValue({} as any);
      mockTx.invitation.update.mockResolvedValue({} as any);

      const result = await acceptInvitation(
        mockToken,
        { name: "New User", password: "Password123!" },
        mockJwtSign,
      );

      expect(result.data).toBeDefined();
      expect(mockTx.tenantMembership.create).toHaveBeenCalledWith({
        data: {
          tenantId,
          userId: "user-new",
          role: "member",
        },
      });
      expect(mockTx.invitation.update).toHaveBeenCalled();
    });

    it("hashes new user password via static argon2 import during acceptance (Point 3.8)", async () => {
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue({
        id: "inv-point38",
        tenantId,
        email: "brandnew@example.com",
        role: "member",
        token: "hashed_invite-token-point38",
        expiresAt: new Date(Date.now() + 86400000),
      } as any);
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      mockTx.tenantMembership.findUnique.mockResolvedValue(null);
      mockTx.subscription.findUnique.mockResolvedValue({
        seatLimit: 5,
      } as any);
      mockTx.tenantMembership.count.mockResolvedValue(0);
      mockTx.user.create.mockResolvedValue({
        id: "user-point38",
        email: "brandnew@example.com",
        name: "Brand New",
      });
      mockTx.tenantMembership.create.mockResolvedValue({} as any);
      mockTx.invitation.update.mockResolvedValue({} as any);

      const result = await acceptInvitation(
        mockToken,
        { name: "Brand New", password: "Password123!" },
        mockJwtSign,
      );

      expect(result.data).toBeDefined();
      expect(argon2.hash).toHaveBeenCalledWith("Password123!");
    });
  });

  describe("registerUser (Starter Subscription Provisioning)", () => {
    it("provisions starter subscription with seatLimit 3 during registration", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
      mockTx.user.create.mockResolvedValue({
        id: "user-owner",
        email: "owner@test.com",
        name: "Owner",
      });
      mockTx.tenant.findUnique.mockResolvedValue(null);
      mockTx.tenant.create.mockResolvedValue({
        id: "tenant-new-123",
        name: "New Org",
        slug: "new-org",
      });
      mockTx.tenantMembership.create.mockResolvedValue({
        id: "mem-owner",
      });
      mockTx.subscription.create.mockResolvedValue({
        id: "sub-starter",
        tenantId: "tenant-new-123",
        seatLimit: 3,
        planTier: PlanTier.STARTER,
      });

      const mockSignJwt = vi.fn().mockReturnValue("jwt-token-owner");
      const result = await registerUser(
        {
          email: "owner@test.com",
          password: "SecurePassword123!",
          name: "Owner",
          tenantName: "New Org",
        },
        mockSignJwt,
      );

      expect(result.data).toBeDefined();
      expect(mockTx.subscription.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: "tenant-new-123",
          seatLimit: 3,
          planTier: PlanTier.STARTER,
          status: SubscriptionStatus.TRIALING,
        }),
      });
    });
  });
});
