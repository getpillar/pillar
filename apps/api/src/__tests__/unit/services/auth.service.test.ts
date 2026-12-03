/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as argon2 from "argon2";
import {
  registerUser,
  loginUser,
  verifyRefreshToken,
  switchTenant,
} from "@/modules/auth/services/auth.service.js";
import { prisma, runInTransaction } from "@pillar/database";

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
        update: vi.fn(),
      },
      tenant: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      tenantMembership: {
        create: vi.fn(),
        findMany: vi.fn(),
      },
      refreshToken: {
        findUnique: vi.fn(),
        findFirst: vi.fn().mockResolvedValue({ id: "rt-active" }),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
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

vi.mock("@/common/utils/token.util.js", () => {
  return {
    hashToken: vi.fn().mockReturnValue("hashed-token-123"),
    issueRefreshToken: vi.fn().mockResolvedValue("new-refresh-token-xyz"),
  };
});

vi.mock("argon2", () => {
  return {
    hash: vi.fn().mockResolvedValue("$argon2id$mockedhashedpassword"),
    verify: vi.fn(),
  };
});

describe("Auth Service (Deterministic Default Membership & Tenant Switching)", () => {
  const mockSignJwt = vi.fn().mockReturnValue("signed-jwt-token");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("loginUser (Deterministic Membership Selection)", () => {
    it("returns INVALID_CREDENTIALS when user does not exist", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
      vi.mocked(argon2.verify).mockResolvedValue(false);

      const result = await loginUser(
        { email: "unknown@example.com", password: "Password123!" },
        mockSignJwt,
      );

      expect(result).toEqual({ error: "INVALID_CREDENTIALS" });
    });

    it("returns INVALID_CREDENTIALS when password does not match", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
        passwordHash: "$argon2id$somehash",
      } as any);
      vi.mocked(argon2.verify).mockResolvedValue(false);

      const result = await loginUser(
        { email: "test@example.com", password: "WrongPassword!" },
        mockSignJwt,
      );

      expect(result).toEqual({ error: "INVALID_CREDENTIALS" });
    });

    it("returns NO_TENANT when user has empty memberships", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
        passwordHash: "$argon2id$somehash",
        memberships: [],
      } as any);
      vi.mocked(argon2.verify).mockResolvedValue(true);

      const result = await loginUser(
        { email: "test@example.com", password: "Password123!" },
        mockSignJwt,
      );

      expect(result).toEqual({ error: "NO_TENANT" });
    });

    it("deterministically selects the primary (earliest joined) membership when no tenantId is specified", async () => {
      const memberships = [
        {
          id: "mem-1",
          tenantId: "tenant-first-100",
          role: "owner",
          joinedAt: new Date("2024-01-01"),
          tenant: { id: "tenant-first-100", name: "Alpha Builders" },
        },
        {
          id: "mem-2",
          tenantId: "tenant-second-200",
          role: "admin",
          joinedAt: new Date("2024-06-01"),
          tenant: { id: "tenant-second-200", name: "Beta Constructors" },
        },
      ];

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
        passwordHash: "$argon2id$somehash",
        memberships,
      } as any);
      vi.mocked(argon2.verify).mockResolvedValue(true);
      vi.mocked(prisma.user.update).mockResolvedValue({} as any);

      const result = await loginUser(
        { email: "test@example.com", password: "Password123!" },
        mockSignJwt,
      );

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: "test@example.com" },
        include: {
          memberships: {
            include: { tenant: true },
            orderBy: { joinedAt: "asc" },
          },
        },
      });

      expect(mockSignJwt).toHaveBeenCalledWith(
        { sub: "user-1", tenantId: "tenant-first-100" },
        expect.any(Object),
      );

      expect(result.data?.defaultMembership?.tenantId).toBe("tenant-first-100");
    });

    it("selects the requested tenantId when specified in login payload and user is a member", async () => {
      const memberships = [
        {
          id: "mem-1",
          tenantId: "tenant-first-100",
          role: "owner",
          joinedAt: new Date("2024-01-01"),
          tenant: { id: "tenant-first-100", name: "Alpha Builders" },
        },
        {
          id: "mem-2",
          tenantId: "tenant-second-200",
          role: "admin",
          joinedAt: new Date("2024-06-01"),
          tenant: { id: "tenant-second-200", name: "Beta Constructors" },
        },
      ];

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
        passwordHash: "$argon2id$somehash",
        memberships,
      } as any);
      vi.mocked(argon2.verify).mockResolvedValue(true);
      vi.mocked(prisma.user.update).mockResolvedValue({} as any);

      const result = await loginUser(
        {
          email: "test@example.com",
          password: "Password123!",
          tenantId: "tenant-second-200",
        },
        mockSignJwt,
      );

      expect(mockSignJwt).toHaveBeenCalledWith(
        { sub: "user-1", tenantId: "tenant-second-200" },
        expect.any(Object),
      );

      expect(result.data?.defaultMembership?.tenantId).toBe(
        "tenant-second-200",
      );
    });
  });

  describe("switchTenant", () => {
    it("returns USER_NOT_FOUND if user does not exist", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      const result = await switchTenant(
        "missing-user",
        "tenant-1",
        mockSignJwt,
      );
      expect(result).toEqual({ error: "USER_NOT_FOUND" });
    });

    it("returns TENANT_ACCESS_DENIED when user is not a member of target tenant", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        memberships: [{ tenantId: "tenant-own-1", role: "member" }],
      } as any);

      const result = await switchTenant(
        "user-1",
        "unauthorized-tenant-2",
        mockSignJwt,
      );
      expect(result).toEqual({ error: "TENANT_ACCESS_DENIED" });
      expect(mockSignJwt).not.toHaveBeenCalled();
    });

    it("successfully issues a new JWT for the target tenant when user has active membership", async () => {
      const targetMembership = {
        id: "mem-2",
        tenantId: "tenant-target-2",
        role: "admin",
        joinedAt: new Date(),
        tenant: { id: "tenant-target-2", name: "Target Org" },
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        memberships: [
          { tenantId: "tenant-1", role: "owner" },
          targetMembership,
        ],
      } as any);

      const result = await switchTenant(
        "user-1",
        "tenant-target-2",
        mockSignJwt,
      );

      expect(mockSignJwt).toHaveBeenCalledWith(
        { sub: "user-1", tenantId: "tenant-target-2" },
        expect.any(Object),
      );

      expect(result).toEqual({
        data: {
          tenantId: "tenant-target-2",
          membership: targetMembership,
          tokens: { accessToken: "signed-jwt-token", expiresIn: 900 },
        },
      });
    });
  });

  describe("verifyRefreshToken", () => {
    it("returns INVALID_TOKEN when token not found in database", async () => {
      vi.mocked(prisma.refreshToken.findUnique).mockResolvedValue(null);

      const result = await verifyRefreshToken("nonexistent-hash", mockSignJwt);
      expect(result).toEqual({ error: "INVALID_TOKEN" });
    });

    it("revokes token family when a revoked token is reused outside the grace period", async () => {
      vi.mocked(prisma.refreshToken.findUnique).mockResolvedValue({
        id: "rt-1",
        familyId: "fam-100",
        revokedAt: new Date(Date.now() - 15000), // 15 seconds ago (> 10s grace window)
        expiresAt: new Date(Date.now() + 100000),
      } as any);

      const result = await verifyRefreshToken("reused-hash", mockSignJwt);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: "fam-100" },
        data: { revokedAt: expect.any(Date) },
      });
      expect(result).toEqual({ error: "INVALID_TOKEN" });
    });

    it("allows refresh and does not revoke family when token is reused within the 10-second grace period", async () => {
      vi.mocked(prisma.refreshToken.findUnique).mockResolvedValue({
        id: "rt-1",
        userId: "user-1",
        familyId: "fam-100",
        revokedAt: new Date(Date.now() - 2000), // 2 seconds ago (within 10s grace window)
        expiresAt: new Date(Date.now() + 100000),
      } as any);

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        memberships: [
          {
            id: "mem-1",
            tenantId: "tenant-primary",
            role: "owner",
            joinedAt: new Date("2024-01-01"),
          },
        ],
      } as any);

      const result = await verifyRefreshToken(
        "reused-within-grace-hash",
        mockSignJwt,
      );

      // Family should NOT be revoked
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
      // Token revokedAt should NOT be overwritten (prevents sliding window)
      expect(prisma.refreshToken.update).not.toHaveBeenCalled();

      expect(result).toEqual({
        data: {
          user: expect.objectContaining({ id: "user-1" }),
          defaultMembership: expect.objectContaining({
            tenantId: "tenant-primary",
          }),
          familyId: "fam-100",
          tokens: {
            accessToken: "signed-jwt-token",
            refreshToken: "new-refresh-token-xyz",
            expiresIn: 900,
          },
        },
      });
    });

    it("deterministically selects primary membership and rotates refresh token", async () => {
      vi.mocked(prisma.refreshToken.findUnique).mockResolvedValue({
        id: "rt-1",
        userId: "user-1",
        familyId: "fam-100",
        revokedAt: null,
        expiresAt: new Date(Date.now() + 100000),
      } as any);

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-1",
        memberships: [
          {
            id: "mem-1",
            tenantId: "tenant-primary",
            role: "owner",
            joinedAt: new Date("2024-01-01"),
          },
        ],
      } as any);

      vi.mocked(prisma.refreshToken.update).mockResolvedValue({} as any);

      const result = await verifyRefreshToken("valid-hash", mockSignJwt);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: "user-1" },
        include: {
          memberships: {
            include: { tenant: true },
            orderBy: { joinedAt: "asc" },
          },
        },
      });

      expect(mockSignJwt).toHaveBeenCalledWith(
        { sub: "user-1", tenantId: "tenant-primary" },
        expect.any(Object),
      );

      expect(result.data?.tokens.refreshToken).toBe("new-refresh-token-xyz");
    });
  });

  describe("registerUser", () => {
    it("returns USER_EXISTS when user email is already registered", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: "user-existing",
        email: "taken@example.com",
      } as any);

      const result = await registerUser(
        {
          email: "taken@example.com",
          password: "Password123!",
          name: "John Doe",
          tenantName: "Acme Corp",
        },
        mockSignJwt,
      );

      expect(result).toEqual({ error: "USER_EXISTS" });
      expect(runInTransaction).not.toHaveBeenCalled();
    });

    it("creates user, unique tenant, owner membership, and returns tokens", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
      mockTx.tenant.findUnique.mockResolvedValue(null);
      mockTx.user.create.mockResolvedValue({
        id: "user-new",
        email: "new@example.com",
        name: "New User",
      });
      mockTx.tenant.create.mockResolvedValue({
        id: "tenant-new",
        name: "New Builders Inc",
        slug: "new-builders-inc",
      });
      mockTx.tenantMembership.create.mockResolvedValue({
        id: "mem-new",
        role: "owner",
      });

      const result = await registerUser(
        {
          email: "new@example.com",
          password: "Password123!",
          name: "New User",
          tenantName: "New Builders Inc",
        },
        mockSignJwt,
      );

      expect(mockTx.user.create).toHaveBeenCalled();
      expect(mockTx.tenant.create).toHaveBeenCalledWith({
        data: { name: "New Builders Inc", slug: "new-builders-inc" },
      });
      expect(mockTx.tenantMembership.create).toHaveBeenCalledWith({
        data: { tenantId: "tenant-new", userId: "user-new", role: "owner" },
      });
      expect(result.data?.tokens.accessToken).toBe("signed-jwt-token");
    });
  });
});
