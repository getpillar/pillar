import { describe, it, expect, vi, beforeEach } from "vitest";
import { Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { notificationsQueue } from "@/common/queues.js";
import {
  createInvitation,
  resendInvitation,
} from "@/modules/invitations/services/invitation.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    invitation: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    subscription: {
      findUnique: vi.fn(),
    },
    tenantMembership: {
      count: vi.fn(),
      findFirst: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn) => fn(prisma)),
}));

vi.mock("@/common/queues.js", () => ({
  notificationsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-inv-1" }),
  },
}));

vi.mock("@/common/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("InvitationService Email Dispatch Suite", () => {
  const tenantId = "tenant-uuid-111";
  const userId = "user-uuid-222";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(null);
  });

  describe("createInvitation", () => {
    it("should create invitation and enqueue invitation-email job", async () => {
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue(null);
      // TYPE-CAST-REASON: Partial mock for Subscription record in unit test
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId,
        seatLimit: 10,
      } as unknown as Awaited<
        ReturnType<typeof prisma.subscription.findUnique>
      >);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(2);

      const mockExpiresAt = new Date("2026-12-07T12:00:00.000Z");
      const mockCreatedAt = new Date("2026-11-30T12:00:00.000Z");

      // TYPE-CAST-REASON: Partial mock for Invitation record in unit test
      vi.mocked(prisma.invitation.create).mockResolvedValue({
        id: "invite-123",
        tenantId,
        email: "alice@partner.com",
        role: Role.Manager,
        token: "hashed-token-val",
        expiresAt: mockExpiresAt,
        acceptedAt: null,
        invitedBy: userId,
        createdAt: mockCreatedAt,
        tenant: { name: "Apex Builders" },
        inviter: { name: "Bob Supervisor" },
      } as unknown as Awaited<ReturnType<typeof prisma.invitation.create>>);

      const result = await createInvitation(tenantId, userId, {
        email: "alice@partner.com",
        role: Role.Manager,
      });

      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe("invite-123");
      expect(result.data?.email).toBe("alice@partner.com");
      expect(result.data?.inviteUrl).toContain("/invite/");

      // Verify job was enqueued
      expect(notificationsQueue.add).toHaveBeenCalledTimes(1);
      expect(notificationsQueue.add).toHaveBeenCalledWith(
        "invitation-email",
        expect.objectContaining({
          tenantId,
          userId,
          to: "alice@partner.com",
          inviterName: "Bob Supervisor",
          tenantName: "Apex Builders",
          role: Role.Manager,
          inviteUrl: expect.stringContaining("/invite/"),
          expiresAt: mockExpiresAt.toISOString(),
        }),
        expect.objectContaining({
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: true,
        }),
      );
    });

    it("should succeed and return inviteUrl even if BullMQ enqueue fails", async () => {
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(1);

      // TYPE-CAST-REASON: Partial mock for Invitation record in unit test
      vi.mocked(prisma.invitation.create).mockResolvedValue({
        id: "invite-fail-queue",
        tenantId,
        email: "charlie@partner.com",
        role: Role.Member,
        token: "hashed-token-val",
        expiresAt: new Date("2026-12-07T12:00:00.000Z"),
        acceptedAt: null,
        invitedBy: userId,
        createdAt: new Date(),
        tenant: { name: "Resilient Construction" },
        inviter: { name: "Lead Architect" },
      } as unknown as Awaited<ReturnType<typeof prisma.invitation.create>>);

      vi.mocked(notificationsQueue.add).mockRejectedValueOnce(
        new Error("Redis connection refused"),
      );

      const result = await createInvitation(tenantId, userId, {
        email: "charlie@partner.com",
        role: Role.Member,
      });

      // Mutation should still succeed
      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe("invite-fail-queue");
      expect(result.data?.inviteUrl).toBeDefined();
    });

    it("enforces role hierarchy on createInvitation when requestingRole is provided (SEC-02)", async () => {
      const managerInvitingAdmin = await createInvitation(
        tenantId,
        userId,
        { email: "admin@partner.com", role: Role.Admin },
        Role.Manager,
      );
      expect(managerInvitingAdmin.error).toBe("FORBIDDEN");

      const adminInvitingAdmin = await createInvitation(
        tenantId,
        userId,
        { email: "admin2@partner.com", role: Role.Admin },
        Role.Admin,
      );
      expect(adminInvitingAdmin.error).toBe("FORBIDDEN");

      const managerInvitingManager = await createInvitation(
        tenantId,
        userId,
        { email: "mgr@partner.com", role: Role.Manager },
        Role.Manager,
      );
      expect(managerInvitingManager.error).toBe("FORBIDDEN");
      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });
  });

  describe("resendInvitation", () => {
    it("should update token and re-enqueue invitation-email job", async () => {
      const mockExisting = {
        id: "invite-existing-456",
        tenantId,
        email: "dana@subcontractor.com",
        role: "SUBCONTRACTOR",
        token: "old-hash",
        expiresAt: new Date("2026-11-20T12:00:00.000Z"),
        acceptedAt: null,
        invitedBy: userId,
        createdAt: new Date("2026-11-13T12:00:00.000Z"),
      };

      // TYPE-CAST-REASON: Partial mock for Invitation record in unit test
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue(
        mockExisting as unknown as Awaited<
          ReturnType<typeof prisma.invitation.findFirst>
        >,
      );

      const newExpiresAt = new Date("2026-12-07T12:00:00.000Z");
      // TYPE-CAST-REASON: Partial mock for Invitation record in unit test
      vi.mocked(prisma.invitation.update).mockResolvedValue({
        ...mockExisting,
        token: "new-hash",
        expiresAt: newExpiresAt,
        tenant: { name: "Apex Builders" },
        inviter: { name: "Bob Supervisor" },
      } as unknown as Awaited<ReturnType<typeof prisma.invitation.update>>);

      const result = await resendInvitation("invite-existing-456", tenantId);

      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe("invite-existing-456");
      expect(result.data?.inviteUrl).toBeDefined();

      expect(notificationsQueue.add).toHaveBeenCalledTimes(1);
      expect(notificationsQueue.add).toHaveBeenCalledWith(
        "invitation-email",
        expect.objectContaining({
          tenantId,
          userId,
          to: "dana@subcontractor.com",
          inviterName: "Bob Supervisor",
          tenantName: "Apex Builders",
          role: "SUBCONTRACTOR",
          inviteUrl: expect.stringContaining("/invite/"),
        }),
        expect.objectContaining({
          attempts: 3,
        }),
      );
    });

    it("should return NOT_FOUND if invitation does not exist", async () => {
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue(null);

      const result = await resendInvitation("non-existent", tenantId);

      expect(result.error).toBe("NOT_FOUND");
      expect(notificationsQueue.add).not.toHaveBeenCalled();
    });

    it("should succeed even if BullMQ enqueue fails on resend", async () => {
      const mockExisting = {
        id: "invite-resend-err",
        tenantId,
        email: "dana@subcontractor.com",
        role: "SUBCONTRACTOR",
        token: "old-hash",
        expiresAt: new Date("2026-11-20T12:00:00.000Z"),
        acceptedAt: null,
        invitedBy: userId,
        createdAt: new Date("2026-11-13T12:00:00.000Z"),
      };

      // TYPE-CAST-REASON: Partial mock for Invitation record in unit test
      vi.mocked(prisma.invitation.findFirst).mockResolvedValue(
        mockExisting as unknown as Awaited<
          ReturnType<typeof prisma.invitation.findFirst>
        >,
      );
      // TYPE-CAST-REASON: Partial mock for Invitation record in unit test
      vi.mocked(prisma.invitation.update).mockResolvedValue({
        ...mockExisting,
        token: "new-hash",
        expiresAt: new Date(),
        tenant: { name: "Apex Builders" },
        inviter: { name: "Bob Supervisor" },
      } as unknown as Awaited<ReturnType<typeof prisma.invitation.update>>);

      vi.mocked(notificationsQueue.add).mockRejectedValueOnce(
        new Error("Redis queue down"),
      );

      const result = await resendInvitation("invite-resend-err", tenantId);

      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe("invite-resend-err");
    });
  });
});
