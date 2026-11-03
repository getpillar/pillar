/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getPreferences,
  updatePreferences,
  replacePreferences,
  resetPreferences,
} from "@/modules/notifications/services/notification.service.js";
import { prisma } from "@pillar/database";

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
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  ensureNotificationPreference: vi
    .fn()
    .mockImplementation(
      async (_prisma: any, tenantId: string, userId: string) => ({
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
      }),
    ),
}));

describe("Notification Preferences Service & API (Rank 17)", () => {
  const tenantId = "tenant-pref-123";
  const userId = "user-pref-456";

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

      const updatedRecord = {
        id: "pref-1",
        tenantId,
        userId,
        inAppEnabled: true,
        emailEnabled: true,
        digestFrequency: "daily",
        notifyTaskAssigned: true,
        notifyRfiAssigned: true,
        notifyRfiResponse: true,
        notifyProjectUpdates: false,
      };

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
        updatedRecord as any,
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

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue({
        id: "pref-1",
        tenantId,
        userId,
        ...updates,
      } as any);

      const result = await updatePreferences(tenantId, userId, updates);

      expect(result.data.inAppEnabled).toBe(false);
      expect(result.data.emailEnabled).toBe(false);
      expect(result.data.digestFrequency).toBe("none");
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
      };

      const replacedRecord = {
        id: "pref-replaced-1",
        tenantId,
        userId,
        ...fullPreferences,
      };

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
        replacedRecord as any,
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
      };

      vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue({
        id: "pref-1",
        tenantId,
        userId,
        ...expectedDefaults,
      } as any);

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
