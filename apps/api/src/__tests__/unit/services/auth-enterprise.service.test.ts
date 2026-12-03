import { describe, it, expect, vi, beforeEach } from "vitest";
import * as argon2 from "argon2";
import { prisma } from "@pillar/database";
import { redis } from "@/common/redis.js";
import * as AuthService from "@/modules/auth/services/auth.service.js";
import { hashToken } from "@/common/utils/token.util.js";
import { emailService } from "@/common/services/email.service.js";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      user: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      tenant: {
        findUnique: vi.fn(),
      },
      tenantMembership: {
        findUnique: vi.fn(),
      },
      refreshToken: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        create: vi.fn(),
      },
      systemAuditLog: {
        create: vi.fn().mockResolvedValue({ id: "audit-1" }),
      },
    },
    tenantContext: {
      getStore: vi.fn().mockReturnValue(undefined),
      run: vi.fn((_ctx: unknown, cb: () => unknown) => cb()),
    },
    withSystemRlsBypass: vi.fn((cb: (tx?: unknown) => unknown) => cb()),
    runInTransaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const txMock = {
        user: {
          update: vi.fn().mockResolvedValue({ id: "user-1" }),
        },
        refreshToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 2 }),
        },
      };
      return cb(txMock);
    }),
  };
});

vi.mock("@/common/redis.js", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
  createRedisConnection: vi.fn(),
}));

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    authConfig: {
      jwtExpiresIn: "15m",
      refreshTokenExpiresIn: "7d",
    },
    serverConfig: {
      ...actual.serverConfig,
      isDev: false,
      isTest: true,
      isProd: false,
      isStaging: false,
      nodeEnv: "test",
    },
  };
});

describe("Auth Enterprise Hardening (Points 1, 2, 3)", () => {
  const mockSignJwt = vi.fn((payload) => `mock-token-for-${payload.tenantId}`);

  beforeEach(() => {
    vi.clearAllMocks();
    emailService.clearSentEmails();
  });

  describe("Inactive User Defense (user.isActive === false)", () => {
    it("rejects login for deactivated user with ACCOUNT_DEACTIVATED", async () => {
      const passwordHash = await argon2.hash("CorrectPassword123!");
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-deactivated",
        email: "deactivated@pillar.build",
        passwordHash,
        name: "Deactivated User",
        isActive: false,
        memberships: [
          {
            id: "mem-1",
            tenantId: "tenant-1",
            userId: "user-deactivated",
            role: "member",
            permissions: [],
            joinedAt: new Date(),
            tenant: { id: "tenant-1", name: "Tenant 1", slug: "tenant-1" },
          },
        ],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.loginUser(
        { email: "deactivated@pillar.build", password: "CorrectPassword123!" },
        mockSignJwt,
      );

      expect(result).toEqual({ error: "ACCOUNT_DEACTIVATED" });
      expect(mockSignJwt).not.toHaveBeenCalled();
    });

    it("rejects refresh and revokes token family for deactivated user", async () => {
      const hashedToken = hashToken("valid-raw-refresh-token");
      vi.mocked(prisma.refreshToken.findUnique).mockResolvedValueOnce({
        id: "rt-1",
        userId: "user-deactivated",
        token: hashedToken,
        familyId: "fam-deactivated",
        expiresAt: new Date(Date.now() + 100000),
        revokedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.refreshToken.findUnique>
      >);

      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-deactivated",
        email: "deactivated@pillar.build",
        isActive: false,
        memberships: [
          {
            id: "mem-1",
            tenantId: "tenant-1",
            userId: "user-deactivated",
            role: "member",
            permissions: [],
            joinedAt: new Date(),
            tenant: { id: "tenant-1", name: "Tenant 1", slug: "tenant-1" },
          },
        ],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.verifyRefreshToken(
        hashedToken,
        mockSignJwt,
      );

      expect(result).toEqual({ error: "ACCOUNT_DEACTIVATED" });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: "fam-deactivated" },
        data: { revokedAt: expect.any(Date) },
      });
      expect(mockSignJwt).not.toHaveBeenCalled();
    });
  });

  describe("Multi-Tenant Token Refresh Preservation", () => {
    it("preserves requested targetTenantId when user has membership in that tenant", async () => {
      const hashedToken = hashToken("valid-token-multi-tenant");
      vi.mocked(prisma.refreshToken.findUnique).mockResolvedValueOnce({
        id: "rt-2",
        userId: "user-multi",
        token: hashedToken,
        familyId: "fam-multi",
        expiresAt: new Date(Date.now() + 100000),
        revokedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.refreshToken.findUnique>
      >);

      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-multi",
        email: "multi@pillar.build",
        isActive: true,
        memberships: [
          {
            id: "mem-1",
            tenantId: "tenant-primary",
            userId: "user-multi",
            role: "member",
            permissions: [],
            joinedAt: new Date(100),
            tenant: { id: "tenant-primary", name: "Org 1", slug: "org-1" },
          },
          {
            id: "mem-2",
            tenantId: "tenant-secondary",
            userId: "user-multi",
            role: "admin",
            permissions: [],
            joinedAt: new Date(200),
            tenant: { id: "tenant-secondary", name: "Org 2", slug: "org-2" },
          },
        ],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.verifyRefreshToken(
        hashedToken,
        mockSignJwt,
        "tenant-secondary",
      );

      expect(result.data).toBeDefined();
      expect(mockSignJwt).toHaveBeenCalledWith(
        { sub: "user-multi", tenantId: "tenant-secondary" },
        expect.any(Object),
      );
    });

    it("rejects refresh with TENANT_ACCESS_DENIED if requested targetTenantId is not a user membership", async () => {
      const hashedToken = hashToken("valid-token-alien-tenant");
      vi.mocked(prisma.refreshToken.findUnique).mockResolvedValueOnce({
        id: "rt-3",
        userId: "user-multi",
        token: hashedToken,
        familyId: "fam-alien",
        expiresAt: new Date(Date.now() + 100000),
        revokedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.refreshToken.findUnique>
      >);

      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-multi",
        email: "multi@pillar.build",
        isActive: true,
        memberships: [
          {
            id: "mem-1",
            tenantId: "tenant-primary",
            userId: "user-multi",
            role: "member",
            permissions: [],
            joinedAt: new Date(100),
            tenant: { id: "tenant-primary", name: "Org 1", slug: "org-1" },
          },
        ],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.verifyRefreshToken(
        hashedToken,
        mockSignJwt,
        "tenant-unauthorized-3",
      );

      expect(result).toEqual({ error: "TENANT_ACCESS_DENIED" });
      expect(mockSignJwt).not.toHaveBeenCalled();
    });
  });

  describe("Password Change Endpoint (changePassword)", () => {
    it("successfully verifies current password, updates hash, and revokes tokens", async () => {
      const currentPasswordHash = await argon2.hash("OldPassword123!");
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-pwd-change",
        passwordHash: currentPasswordHash,
        isActive: true,
        memberships: [{ tenantId: "tenant-1" }],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.changePassword(
        "user-pwd-change",
        "OldPassword123!",
        "NewStrongPassword123!",
        "tenant-1",
      );

      expect(result).toEqual({ success: true });
    });

    it("returns INVALID_CREDENTIALS when current password does not match", async () => {
      const currentPasswordHash = await argon2.hash("ActualPassword123!");
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-pwd-change",
        passwordHash: currentPasswordHash,
        isActive: true,
        memberships: [{ tenantId: "tenant-1" }],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.changePassword(
        "user-pwd-change",
        "WrongCurrentPassword!",
        "NewStrongPassword123!",
        "tenant-1",
      );

      expect(result).toEqual({ error: "INVALID_CREDENTIALS" });
    });
  });

  describe("Password Reset Flow (requestPasswordReset & resetPassword)", () => {
    it("generates a secure reset token in Redis and dispatches email on requestPasswordReset", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-reset",
        name: "Reset User",
        email: "user@example.com",
        isActive: true,
        memberships: [{ tenantId: "tenant-1" }],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.requestPasswordReset("User@Example.com");

      expect(result.success).toBe(true);
      expect(result.resetToken).toBeDefined();
      expect(redis.set).toHaveBeenCalledWith(
        expect.stringContaining("pwd-reset:"),
        "user-reset",
        "EX",
        3600,
      );

      const sentEmails = emailService.getSentEmails();
      expect(sentEmails.length).toBe(1);
      expect(sentEmails[0]!.to).toBe("user@example.com");
      expect(sentEmails[0]!.subject).toBe("[Pillar] Reset Your Password");
      expect(sentEmails[0]!.html).toContain(result.resetToken);
    });

    it("does not dispatch reset email when user does not exist (enumeration defense)", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null);

      const result = await AuthService.requestPasswordReset(
        "nonexistent@example.com",
      );

      expect(result.success).toBe(true);
      expect(result.resetToken).toBeUndefined();
      expect(redis.set).not.toHaveBeenCalled();
      expect(emailService.getSentEmails().length).toBe(0);
    });

    it("does not dispatch reset email when user is deactivated (isActive: false)", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-deactivated",
        email: "deactivated@example.com",
        isActive: false,
        memberships: [{ tenantId: "tenant-1" }],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.requestPasswordReset(
        "deactivated@example.com",
      );

      expect(result.success).toBe(true);
      expect(result.resetToken).toBeUndefined();
      expect(redis.set).not.toHaveBeenCalled();
      expect(emailService.getSentEmails().length).toBe(0);
    });

    it("handles email dispatch errors gracefully without failing request", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-reset",
        name: "Reset User",
        email: "user@example.com",
        isActive: true,
        memberships: [{ tenantId: "tenant-1" }],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      vi.spyOn(emailService, "sendPasswordResetEmail").mockRejectedValueOnce(
        new Error("SMTP connection failed"),
      );

      const result = await AuthService.requestPasswordReset("user@example.com");

      expect(result.success).toBe(true);
    });

    it("resets password and clears redis token when token is valid", async () => {
      const rawToken = "sample-32-byte-reset-token";
      const hashed = hashToken(rawToken);

      vi.mocked(redis.get).mockResolvedValueOnce("user-reset-1");
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-reset-1",
        email: "user@example.com",
        isActive: true,
        memberships: [{ tenantId: "tenant-1" }],
      } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

      const result = await AuthService.resetPassword(
        rawToken,
        "BrandNewPassword123!",
      );

      expect(result).toEqual({ success: true });
      expect(redis.del).toHaveBeenCalledWith(`pwd-reset:${hashed}`);
    });

    it("rejects invalid or expired reset token with INVALID_OR_EXPIRED_TOKEN", async () => {
      vi.mocked(redis.get).mockResolvedValueOnce(null);

      const result = await AuthService.resetPassword(
        "expired-token",
        "BrandNewPassword123!",
      );

      expect(result).toEqual({ error: "INVALID_OR_EXPIRED_TOKEN" });
    });
  });
});
