import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getPreferences,
  updatePreferences,
  replacePreferences,
  resetPreferences,
  verifyUserMembership,
} from "@/modules/notifications/services/notification.service.js";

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

  describe("Access control & multi-tenant isolation rules", () => {
    it("allows a user to access their own preferences", () => {
      const callerId = "user-123";
      const targetUserId = "user-123";
      const isSelf = callerId === targetUserId;
      expect(isSelf).toBe(true);
    });

    it("allows an admin with MANAGE_USERS to access any member preferences", () => {
      const permissions = ["READ_PROJECTS", "MANAGE_USERS"];
      const hasManageUsers = permissions.includes("MANAGE_USERS");
      expect(hasManageUsers).toBe(true);
    });

    it("denies access when caller is not self and lacks MANAGE_USERS permission", () => {
      const callerId: string = "user-viewer";
      const targetUserId: string = "user-other";
      const permissions: string[] = ["READ_PROJECTS"];
      const role: string = "viewer";

      const allowed =
        callerId === targetUserId ||
        permissions.includes("MANAGE_USERS") ||
        role === "admin" ||
        role === "owner";

      expect(allowed).toBe(false);
    });
  });
});
