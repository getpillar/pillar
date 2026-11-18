import { describe, it, expect, vi, beforeEach } from "vitest";
import * as SubcontractorService from "@/modules/subcontractors/services/subcontractor.service.js";
import * as SubcontractorPortalService from "@/modules/subcontractors/services/subcontractor-portal.service.js";
import { prisma } from "@pillar/database";
import * as argon2 from "argon2";
import crypto from "node:crypto";

vi.mock("@pillar/database", () => ({
  prisma: {
    subcontractor: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn) => fn(prisma)),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(null),
  },
}));

describe("Subcontractor Portal Authentication & Hashing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("enablePortalAccess", () => {
    it("should generate a 64-character hex access token and store an Argon2 hash in the database", async () => {
      const mockSub = {
        id: "sub-123",
        tenantId: "tenant-abc",
        companyName: "Acme Electrical",
        deletedAt: null,
      };

      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(
        mockSub as unknown as Awaited<
          ReturnType<typeof prisma.subcontractor.findFirst>
        >,
      );
      vi.mocked(prisma.subcontractor.updateMany).mockResolvedValue({
        count: 1,
      });

      const result = await SubcontractorService.enablePortalAccess(
        "sub-123",
        "tenant-abc",
      );

      expect(result.data).toBeDefined();
      expect(result.data?.accessToken).toBeDefined();
      expect(result.data?.accessToken).toHaveLength(64); // 32 bytes hex = 64 chars

      // Verify that updateMany was called with an Argon2 hash
      expect(prisma.subcontractor.updateMany).toHaveBeenCalledWith({
        where: { id: "sub-123", tenantId: "tenant-abc" },
        data: {
          portalSecretHash: expect.stringMatching(/^\$argon2/),
        },
      });

      // Verify the generated token matches the stored Argon2 hash
      const updateCall = vi.mocked(prisma.subcontractor.updateMany).mock
        .calls[0]!;
      const savedHash = updateCall[0].data.portalSecretHash as string;
      const isMatch = await argon2.verify(savedHash, result.data!.accessToken);
      expect(isMatch).toBe(true);
    });

    it("should return NOT_FOUND if subcontractor does not exist", async () => {
      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(null);

      const result = await SubcontractorService.enablePortalAccess(
        "nonexistent",
        "tenant-abc",
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.subcontractor.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("verifyPortalSecret", () => {
    it("should verify valid plain secret against an Argon2 hash", async () => {
      const plainSecret = "test-secret-token-xyz";
      const hash = await argon2.hash(plainSecret);

      const isValid = await SubcontractorPortalService.verifyPortalSecret(
        plainSecret,
        hash,
      );
      expect(isValid).toBe(true);
    });

    it("should reject invalid plain secret against an Argon2 hash", async () => {
      const plainSecret = "test-secret-token-xyz";
      const hash = await argon2.hash(plainSecret);

      const isValid = await SubcontractorPortalService.verifyPortalSecret(
        "wrong-secret",
        hash,
      );
      expect(isValid).toBe(false);
    });

    it("should support legacy SHA-256 hashes for backward compatibility", async () => {
      const plainSecret = "legacy-token-12345";
      const legacySha256Hash = crypto
        .createHash("sha256")
        .update(plainSecret)
        .digest("hex");

      const isValid = await SubcontractorPortalService.verifyPortalSecret(
        plainSecret,
        legacySha256Hash,
      );
      expect(isValid).toBe(true);
    });

    it("should reject wrong secret against legacy SHA-256 hash", async () => {
      const plainSecret = "legacy-token-12345";
      const legacySha256Hash = crypto
        .createHash("sha256")
        .update(plainSecret)
        .digest("hex");

      const isValid = await SubcontractorPortalService.verifyPortalSecret(
        "invalid-secret",
        legacySha256Hash,
      );
      expect(isValid).toBe(false);
    });

    it("should return false when storedHash is null", async () => {
      const isValid = await SubcontractorPortalService.verifyPortalSecret(
        "some-secret",
        null,
      );
      expect(isValid).toBe(false);
    });
  });

  describe("loginSubcontractor (End-to-End Credential Flow)", () => {
    it("should successfully authenticate with issued Argon2 token and return JWT", async () => {
      const plainSecret = "valid-portal-token-123";
      const portalSecretHash = await argon2.hash(plainSecret);

      const mockSub = {
        id: "sub-999",
        tenantId: "tenant-xyz",
        email: "sub@electric.com",
        isActive: true,
        portalSecretHash,
        companyName: "Apex Electric",
        contactName: "John Doe",
        trade: "Electrical",
      };

      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(
        mockSub as unknown as Awaited<
          ReturnType<typeof prisma.subcontractor.findFirst>
        >,
      );

      const mockSignJwt = vi.fn().mockReturnValue("signed-sub-jwt-token");

      const result = await SubcontractorPortalService.loginSubcontractor(
        "tenant-xyz",
        "sub@electric.com",
        plainSecret,
        mockSignJwt,
      );

      expect(result.data).toBeDefined();
      expect(result.data?.token).toBe("signed-sub-jwt-token");
      expect(result.data?.subcontractor.id).toBe("sub-999");
      expect(mockSignJwt).toHaveBeenCalledWith(
        {
          subcontractorId: "sub-999",
          tenantId: "tenant-xyz",
          type: "subcontractor",
        },
        { expiresIn: "24h" },
      );
    });

    it("should reject login when plain secret does not match", async () => {
      const plainSecret = "valid-portal-token-123";
      const portalSecretHash = await argon2.hash(plainSecret);

      const mockSub = {
        id: "sub-999",
        tenantId: "tenant-xyz",
        email: "sub@electric.com",
        isActive: true,
        portalSecretHash,
      };

      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(
        mockSub as unknown as Awaited<
          ReturnType<typeof prisma.subcontractor.findFirst>
        >,
      );

      const mockSignJwt = vi.fn();

      const result = await SubcontractorPortalService.loginSubcontractor(
        "tenant-xyz",
        "sub@electric.com",
        "invalid-secret",
        mockSignJwt,
      );

      expect(result).toEqual({ error: "INVALID_CREDENTIALS" });
      expect(mockSignJwt).not.toHaveBeenCalled();
    });

    it("should reject login when subcontractor is inactive", async () => {
      const mockSub = {
        id: "sub-999",
        tenantId: "tenant-xyz",
        email: "sub@electric.com",
        isActive: false, // Inactive!
        portalSecretHash: await argon2.hash("token"),
      };

      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(
        mockSub as unknown as Awaited<
          ReturnType<typeof prisma.subcontractor.findFirst>
        >,
      );

      const mockSignJwt = vi.fn();

      const result = await SubcontractorPortalService.loginSubcontractor(
        "tenant-xyz",
        "sub@electric.com",
        "token",
        mockSignJwt,
      );

      expect(result).toEqual({ error: "INVALID_CREDENTIALS" });
      expect(mockSignJwt).not.toHaveBeenCalled();
    });
  });

  describe("verifyActiveSubcontractor", () => {
    it("returns true when subcontractor is active, non-deleted, has portal access, and matches tenantId", async () => {
      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
        id: "sub-999",
        tenantId: "tenant-xyz",
      } as unknown as Awaited<
        ReturnType<typeof prisma.subcontractor.findFirst>
      >);

      const result = await SubcontractorPortalService.verifyActiveSubcontractor(
        "sub-999",
        "tenant-xyz",
      );

      expect(result).toBe(true);
      expect(prisma.subcontractor.findFirst).toHaveBeenCalledWith({
        where: {
          id: "sub-999",
          tenantId: "tenant-xyz",
          isActive: true,
          deletedAt: null,
          portalSecretHash: { not: null },
        },
        select: { id: true, tenantId: true },
      });
    });

    it("returns false when subcontractor is missing, inactive, soft-deleted, or portal access was revoked", async () => {
      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(null);

      const result = await SubcontractorPortalService.verifyActiveSubcontractor(
        "sub-revoked",
        "tenant-xyz",
      );

      expect(result).toBe(false);
    });

    it("returns false when returned subcontractor tenantId does not match claimed tenantId", async () => {
      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
        id: "sub-999",
        tenantId: "tenant-other",
      } as unknown as Awaited<
        ReturnType<typeof prisma.subcontractor.findFirst>
      >);

      const result = await SubcontractorPortalService.verifyActiveSubcontractor(
        "sub-999",
        "tenant-xyz",
      );

      expect(result).toBe(false);
    });
  });
});
