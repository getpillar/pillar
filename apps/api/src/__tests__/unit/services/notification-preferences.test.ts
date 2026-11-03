import { describe, it, expect, vi, beforeEach } from "vitest";
import type { FastifyRequest } from "fastify";
import { Permission, Role } from "@pillar/shared";
import { ForbiddenError, NotFoundError } from "@/common/errors.js";
import {
  getPreferences,
  updatePreferences,
  replacePreferences,
  resetPreferences,
  verifyUserMembership,
} from "@/modules/notifications/services/notification.service.js";
import { checkUserAccess } from "@/modules/notifications/routes/notification.routes.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    notificationPreference: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    tenantMembership: {
      findFirst: vi.fn(),
    },
  },
}));

import { prisma, type NotificationPreference } from "@pillar/database";

vi.mock("@/common/integrations/notifications.js", () => ({
  ensureNotificationPreference: vi
    .fn()
    .mockImplementation(
      async (_prisma: unknown, tenantId: string, userId: string) => ({
        id: "pref-1",
        tenantId,
        userId,
        inAppEnabled: true,
        emailEnabled: false,
        digestFrequency: "immediate",
        notifyTaskAssigned: true,
        notifyRfiAssigned: true,
        notifyRfiResponse: true,
        notifyProjectUpdates: true,
        notifyBudgetAlerts: true,
        notifyDocumentApproval: true,
        notifyChangeOrder: true,
        notifySafetyIncident: true,
        notifyEquipmentStatus: true,
        notifySubmittalWorkflow: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      }),
    ),
}));

describe("Notification Preferences Service & API", () => {
  const tenantId = "tenant-pref-123";
  const userId = "user-pref-456";

  const createMockPreference = (
    overrides: Partial<NotificationPreference> = {},
  ): NotificationPreference => ({
    id: "pref-1",
    tenantId,
    userId,
    inAppEnabled: true,
    emailEnabled: false,
    digestFrequency: "immediate",
    notifyTaskAssigned: true,
    notifyRfiAssigned: true,
    notifyRfiResponse: true,
    notifyProjectUpdates: true,
    notifyBudgetAlerts: true,
    notifyDocumentApproval: true,
    notifyChangeOrder: true,
    notifySafetyIncident: true,
    notifyEquipmentStatus: true,
    notifySubmittalWorkflow: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getPreferences", () => {
    it("retrieves or creates default preferences for tenant and user", async () => {
      const result = await getPreferences(tenantId, userId);

      expect(result.data).toEqual(
        expect.objectContaining({
          tenantId,
          userId,
          inAppEnabled: true,
          emailEnabled: false,
          digestFrequency: "immediate",
        }),
      );
    });
  });

  describe("updatePreferences", () => {
    it("upserts partial preference updates for tenant and user", async () => {
      const updates = {
        emailEnabled: true,
        digestFrequency: "daily" as const,
        notifyProjectUpdates: false,
      };

      const updatedRecord = createMockPreference({
        emailEnabled: true,
        digestFrequency: "daily",
        notifyProjectUpdates: false,
      });

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
        updatedRecord as never,
      );

      const result = await updatePreferences(tenantId, userId, updates);

      expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith({
        where: { tenantId_userId: { tenantId, userId } },
        create: { tenantId, userId, ...updates },
        update: updates,
      });
      expect(result.data).toEqual(updatedRecord);
    });

    it("supports disabling all in-app and email delivery", async () => {
      const updates = {
        inAppEnabled: false,
        emailEnabled: false,
        digestFrequency: "none" as const,
      };

      const updatedRecord = createMockPreference({
        inAppEnabled: false,
        emailEnabled: false,
        digestFrequency: "none",
      });

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
        updatedRecord as never,
      );

      const result = await updatePreferences(tenantId, userId, updates);

      expect(result.data.inAppEnabled).toBe(false);
      expect(result.data.emailEnabled).toBe(false);
      expect(result.data.digestFrequency).toBe("none");
    });

    it("supports updating the 6 modular preference flags (Point 5.6)", async () => {
      const updates = {
        notifyBudgetAlerts: false,
        notifyDocumentApproval: true,
        notifyChangeOrder: false,
        notifySafetyIncident: true,
        notifyEquipmentStatus: false,
        notifySubmittalWorkflow: true,
      };

      const updatedRecord = createMockPreference(updates);

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
        updatedRecord as never,
      );

      const result = await updatePreferences(tenantId, userId, updates);

      expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith({
        where: { tenantId_userId: { tenantId, userId } },
        create: { tenantId, userId, ...updates },
        update: updates,
      });
      expect(result.data.notifyBudgetAlerts).toBe(false);
      expect(result.data.notifyDocumentApproval).toBe(true);
      expect(result.data.notifyChangeOrder).toBe(false);
      expect(result.data.notifySafetyIncident).toBe(true);
      expect(result.data.notifyEquipmentStatus).toBe(false);
      expect(result.data.notifySubmittalWorkflow).toBe(true);
    });
  });

  describe("replacePreferences", () => {
    it("upserts full replacement preferences for tenant and user", async () => {
      const fullPreferences = {
        inAppEnabled: true,
        emailEnabled: true,
        digestFrequency: "weekly" as const,
        notifyTaskAssigned: false,
        notifyRfiAssigned: true,
        notifyRfiResponse: false,
        notifyProjectUpdates: true,
        notifyBudgetAlerts: true,
        notifyDocumentApproval: false,
        notifyChangeOrder: true,
        notifySafetyIncident: false,
        notifyEquipmentStatus: true,
        notifySubmittalWorkflow: false,
      };

      const replacedRecord = createMockPreference({
        id: "pref-replaced-1",
        ...fullPreferences,
      });

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
        replacedRecord as never,
      );

      const result = await replacePreferences(
        tenantId,
        userId,
        fullPreferences,
      );

      expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith({
        where: { tenantId_userId: { tenantId, userId } },
        create: { tenantId, userId, ...fullPreferences },
        update: fullPreferences,
      });
      expect(result.data).toEqual(replacedRecord);
    });
  });

  describe("resetPreferences", () => {
    it("resets preferences to system default values", async () => {
      const expectedDefaults = {
        inAppEnabled: true,
        emailEnabled: false,
        digestFrequency: "immediate",
        notifyTaskAssigned: true,
        notifyRfiAssigned: true,
        notifyRfiResponse: true,
        notifyProjectUpdates: true,
        notifyBudgetAlerts: true,
        notifyDocumentApproval: true,
        notifyChangeOrder: true,
        notifySafetyIncident: true,
        notifyEquipmentStatus: true,
        notifySubmittalWorkflow: true,
      };

      const resetRecord = createMockPreference(expectedDefaults);

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
        resetRecord as never,
      );

      const result = await resetPreferences(tenantId, userId);

      expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith({
        where: { tenantId_userId: { tenantId, userId } },
        create: { tenantId, userId, ...expectedDefaults },
        update: expectedDefaults,
      });
      expect(result.data).toEqual(
        expect.objectContaining({
          inAppEnabled: true,
          emailEnabled: false,
          digestFrequency: "immediate",
        }),
      );
    });
  });

  describe("verifyUserMembership (Point 5.8)", () => {
    it("returns true when tenant membership exists", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: "membership-1",
      } as never);

      const result = await verifyUserMembership(tenantId, userId);

      expect(prisma.tenantMembership.findFirst).toHaveBeenCalledWith({
        where: { tenantId, userId },
        select: { id: true },
      });
      expect(result).toBe(true);
    });

    it("returns false when no tenant membership exists", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(
        null as never,
      );

      const result = await verifyUserMembership(tenantId, userId);

      expect(prisma.tenantMembership.findFirst).toHaveBeenCalledWith({
        where: { tenantId, userId },
        select: { id: true },
      });
      expect(result).toBe(false);
    });

    it("strictly isolates query by tenantId to prevent cross-tenant enumeration", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(
        null as never,
      );

      await verifyUserMembership("other-tenant-999", userId);

      expect(prisma.tenantMembership.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "other-tenant-999",
            userId,
          }),
        }),
      );
    });
  });

  describe("checkUserAccess (Point 5.4)", () => {
    const mockRequest = (
      overrides: Partial<{
        userId: string;
        userRole: Role;
        userPermissions: Permission[];
      }> = {},
    ): FastifyRequest =>
      ({
        userId,
        userRole: Role.Member,
        userPermissions: [],
        ...overrides,
      }) as unknown as FastifyRequest;

    it("allows a user to access their own preferences when tenant membership exists", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: "membership-1",
      } as never);

      const request = mockRequest({ userId });
      await expect(
        checkUserAccess(request, userId, tenantId),
      ).resolves.toBeUndefined();
    });

    it("allows an admin or owner to access any tenant member preferences", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: "membership-2",
      } as never);

      const adminReq = mockRequest({
        userId: "admin-user",
        userRole: Role.Admin,
      });
      await expect(
        checkUserAccess(adminReq, "other-user", tenantId),
      ).resolves.toBeUndefined();

      const ownerReq = mockRequest({
        userId: "owner-user",
        userRole: Role.Owner,
      });
      await expect(
        checkUserAccess(ownerReq, "other-user", tenantId),
      ).resolves.toBeUndefined();
    });

    it("allows a user with MANAGE_USERS permission to access any member preferences", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: "membership-3",
      } as never);

      const managerReq = mockRequest({
        userId: "manager-user",
        userRole: Role.Member,
        userPermissions: [Permission.MANAGE_USERS],
      });
      await expect(
        checkUserAccess(managerReq, "other-user", tenantId),
      ).resolves.toBeUndefined();
    });

    it("throws ForbiddenError when caller is not self and lacks required permissions", async () => {
      const viewerReq = mockRequest({
        userId: "viewer-user",
        userRole: Role.Viewer,
        userPermissions: [Permission.READ_PROJECTS],
      });

      await expect(
        checkUserAccess(viewerReq, "other-user", tenantId),
      ).rejects.toThrow(ForbiddenError);

      await expect(
        checkUserAccess(viewerReq, "other-user", tenantId),
      ).rejects.toThrow(
        "You do not have permission to manage this user's notification preferences",
      );
    });

    it("throws NotFoundError when target user is not a member of current tenant", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(
        null as never,
      );

      const adminReq = mockRequest({
        userId: "admin-user",
        userRole: Role.Admin,
      });

      await expect(
        checkUserAccess(adminReq, "non-existent-user", tenantId),
      ).rejects.toThrow(NotFoundError);
    });
  });
});
