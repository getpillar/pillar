/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { invitationRoutes } from "@/modules/invitations/routes/invitation.routes.js";
import { prisma } from "@pillar/database";
import * as argon2 from "argon2";
import { hashToken } from "@/common/utils/token.util.js";

vi.mock("@pillar/database", () => {
  const mockPrisma = {
    invitation: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    tenantMembership: {
      findUnique: vi.fn(),
      create: vi.fn(),
      count: vi.fn().mockResolvedValue(1),
    },
    subscription: {
      findUnique: vi.fn().mockResolvedValue({ seatLimit: 10 }),
    },
    refreshToken: {
      create: vi.fn().mockResolvedValue({
        id: "rt_123",
        token: "hashed_refresh_token",
        userId: "user-victim-id",
        expiresAt: new Date(Date.now() + 7 * 86400000),
      }),
    },
  };
  return {
    prisma: mockPrisma,
    withSystemRlsBypass: vi.fn((callback) => callback(mockPrisma)),
    runInTransaction: vi.fn((callback) => callback(mockPrisma)),
  };
});

describe("Invitation Security: Account Takeover (ATO) Prevention (Bug 2)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const victimUserId = "victim-user-uuid-1234";
  const victimEmail = "victim@enterprise.com";
  const rawToken = "raw_secret_invite_token_xyz";
  const hashedInviteToken = hashToken(rawToken);

  let correctPasswordHash: string;
  const correctPassword = "CorrectSuperSecurePassword123!";

  beforeEach(async () => {
    vi.clearAllMocks();
    correctPasswordHash = await argon2.hash(correctPassword);
  });

  const buildApp = async () => {
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);

    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });

    app.setErrorHandler((error: any, _request, reply) => {
      if (error?.name === "ZodError" || error?.issues) {
        return reply.status(400).send({
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Validation failed" },
        });
      }
      return reply.send(error);
    });

    await app.register(invitationRoutes, { prefix: "/invitations" });
    return app;
  };

  const setupMockInvitation = (email = victimEmail) => {
    vi.mocked(prisma.invitation.findFirst).mockResolvedValue({
      id: "inv-1",
      tenantId,
      email,
      role: "member",
      token: hashedInviteToken,
      expiresAt: new Date(Date.now() + 86400000),
      tenant: { name: "Acme Corp", logoUrl: null },
      inviter: { name: "Admin Bob" },
    } as any);
  };

  describe("Existing User Account Takeover Vectors", () => {
    it("REJECTS unauthenticated empty payload {} on existing user invite with 401 UNAUTHORIZED", async () => {
      const app = await buildApp();
      setupMockInvitation();

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: victimUserId,
        email: victimEmail,
        name: "Victim User",
        passwordHash: correctPasswordHash,
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${rawToken}`,
        payload: {},
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe("UNAUTHORIZED");
      expect(body.error.message).toContain(
        "Password is required to accept invitation",
      );
      expect(prisma.tenantMembership.create).not.toHaveBeenCalled();
    });

    it("REJECTS incorrect password on existing user invite with 401 UNAUTHORIZED", async () => {
      const app = await buildApp();
      setupMockInvitation();

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: victimUserId,
        email: victimEmail,
        name: "Victim User",
        passwordHash: correctPasswordHash,
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${rawToken}`,
        payload: {
          password: "WrongPassword999!",
        },
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe("UNAUTHORIZED");
      expect(body.error.message).toContain(
        "Invalid password for existing account",
      );
      expect(prisma.tenantMembership.create).not.toHaveBeenCalled();
    });

    it("REJECTS when attacker presents their own session token for a different victim email without password", async () => {
      const app = await buildApp();
      setupMockInvitation();

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: victimUserId,
        email: victimEmail,
        name: "Victim User",
        passwordHash: correctPasswordHash,
      } as any);

      // Attacker has an active token for their own account
      const attackerToken = app.jwt.sign({
        sub: "attacker-user-id-666",
        tenantId: "attacker-tenant-id",
      });

      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${rawToken}`,
        headers: {
          authorization: `Bearer ${attackerToken}`,
        },
        payload: {},
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe("UNAUTHORIZED");
      expect(body.error.message).toContain(
        "Password is required to accept invitation",
      );
      expect(prisma.tenantMembership.create).not.toHaveBeenCalled();
    });

    it("ACCEPTS and binds membership when existing user provides correct password", async () => {
      const app = await buildApp();
      setupMockInvitation();

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: victimUserId,
        email: victimEmail,
        name: "Victim User",
        passwordHash: correctPasswordHash,
      } as any);

      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${rawToken}`,
        payload: {
          password: correctPassword,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.user.id).toBe(victimUserId);
      expect(body.data.tokens.accessToken).toBeDefined();
      expect(body.data.tokens.refreshToken).toBeDefined();
      expect(prisma.tenantMembership.create).toHaveBeenCalledWith({
        data: {
          tenantId,
          userId: victimUserId,
          role: "member",
        },
      });
      expect(prisma.invitation.update).toHaveBeenCalled();
    });

    it("ACCEPTS and binds membership when existing user is already authenticated with matching session", async () => {
      const app = await buildApp();
      setupMockInvitation();

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: victimUserId,
        email: victimEmail,
        name: "Victim User",
        passwordHash: correctPasswordHash,
      } as any);

      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue(null);

      const victimSessionToken = app.jwt.sign({
        sub: victimUserId,
        tenantId: "another-tenant-id",
      });

      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${rawToken}`,
        headers: {
          authorization: `Bearer ${victimSessionToken}`,
        },
        payload: {}, // No password required because session is already verified for victimUserId
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.user.id).toBe(victimUserId);
      expect(body.data.tokens.accessToken).toBeDefined();
      expect(prisma.tenantMembership.create).toHaveBeenCalled();
    });
  });

  describe("New User Registration Flow", () => {
    it("REJECTS new user with missing name or short password", async () => {
      const app = await buildApp();
      setupMockInvitation("brandnew@company.com");

      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${rawToken}`,
        payload: {
          name: "A", // too short
          password: "short",
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it("ACCEPTS new user with valid name and password (min 8 chars)", async () => {
      const app = await buildApp();
      setupMockInvitation("brandnew@company.com");

      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.user.create).mockResolvedValue({
        id: "new-user-id-555",
        email: "brandnew@company.com",
        name: "Alice Cooper",
      } as any);
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${rawToken}`,
        payload: {
          name: "Alice Cooper",
          password: "SecureNewPassword123!",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.user.id).toBe("new-user-id-555");
      expect(prisma.user.create).toHaveBeenCalled();
      expect(prisma.tenantMembership.create).toHaveBeenCalled();
    });
  });

  describe("Invitation Validation Metadata (validateInvitationToken)", () => {
    it("identifies whether the invited email already exists in the system", async () => {
      const app = await buildApp();
      setupMockInvitation(victimEmail);

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: victimUserId,
        email: victimEmail,
        name: "Victim User",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/invitations/validate/${rawToken}`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.userExists).toBe(true);
      expect(body.data.userName).toBe("Victim User");
    });

    it("reports userExists: false for new unauthenticated invitees", async () => {
      const app = await buildApp();
      setupMockInvitation("unregistered@company.com");

      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      const res = await app.inject({
        method: "GET",
        url: `/invitations/validate/${rawToken}`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.userExists).toBe(false);
      expect(body.data.userName).toBeUndefined();
    });
  });
});
