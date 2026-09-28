import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockPrisma, mockQueue } = vi.hoisted(() => {
  const mockDb = {
    tenantMembership: {
      findMany: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
    notificationPreference: {
      findMany: vi.fn(),
    },
    notification: {
      create: vi.fn(),
    },
  };

  const mockQ = {
    add: vi.fn(),
  };

  return { mockPrisma: mockDb, mockQueue: mockQ };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
}));

vi.mock("../common/redis.js", () => ({
  redis: {
    publish: vi.fn().mockResolvedValue(1),
  },
  createRedisConnection: vi.fn().mockReturnValue({}),
}));

vi.mock("../common/queues.js", () => ({
  notificationsQueue: mockQueue,
}));

import {
  mapSeverityToPriority,
  resolveCardNotificationRecipients,
  dispatchIntelligenceCardNotification,
} from "../domain/intelligence-card-notification.service.js";

describe("Intelligence Card Notification Service Unit Tests (Phase 2 Task 2.3)", () => {
  const tenantId = "tenant-uuid-111";
  const projectId = "project-uuid-222";
  const cardId = "card-uuid-333";

  beforeEach(() => {
    vi.resetAllMocks();
    mockQueue.add.mockResolvedValue({ id: "job-notification-123" });
  });

  describe("mapSeverityToPriority", () => {
    it("should map critical severity to urgent priority", () => {
      expect(mapSeverityToPriority("critical")).toBe("urgent");
      expect(mapSeverityToPriority("CRITICAL")).toBe("urgent");
    });

    it("should map high severity to high priority", () => {
      expect(mapSeverityToPriority("high")).toBe("high");
      expect(mapSeverityToPriority("HIGH")).toBe("high");
    });

    it("should map medium severity to normal priority", () => {
      expect(mapSeverityToPriority("medium")).toBe("normal");
    });

    it("should map low and info severity to low priority", () => {
      expect(mapSeverityToPriority("low")).toBe("low");
      expect(mapSeverityToPriority("info")).toBe("low");
    });

    it("should default unknown severity to normal priority", () => {
      expect(mapSeverityToPriority("unknown")).toBe("normal");
      expect(mapSeverityToPriority("")).toBe("normal");
    });
  });

  describe("resolveCardNotificationRecipients", () => {
    it("should resolve tenant managers and project creator without duplicates", async () => {
      mockPrisma.tenantMembership.findMany.mockResolvedValue([
        { userId: "user-owner" },
        { userId: "user-pm" },
      ]);
      mockPrisma.project.findFirst.mockResolvedValue({
        createdBy: "user-creator",
      });

      const recipients = await resolveCardNotificationRecipients({
        tenantId,
        projectId,
      });

      expect(recipients).toHaveLength(3);
      expect(recipients).toContain("user-owner");
      expect(recipients).toContain("user-pm");
      expect(recipients).toContain("user-creator");

      expect(mockPrisma.tenantMembership.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          role: { in: ["owner", "admin", "manager"] },
        },
        select: { userId: true },
      });
      expect(mockPrisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId },
        select: { createdBy: true },
      });
    });

    it("should deduplicate if project creator is already in management roles", async () => {
      mockPrisma.tenantMembership.findMany.mockResolvedValue([
        { userId: "user-pm-1" },
        { userId: "user-admin-1" },
      ]);
      mockPrisma.project.findFirst.mockResolvedValue({
        createdBy: "user-pm-1",
      });

      const recipients = await resolveCardNotificationRecipients({
        tenantId,
        projectId,
      });

      expect(recipients).toEqual(["user-pm-1", "user-admin-1"]);
    });

    it("should resolve tenant managers when no projectId is provided", async () => {
      mockPrisma.tenantMembership.findMany.mockResolvedValue([
        { userId: "user-manager-1" },
      ]);

      const recipients = await resolveCardNotificationRecipients({
        tenantId,
        projectId: null,
      });

      expect(recipients).toEqual(["user-manager-1"]);
      expect(mockPrisma.project.findFirst).not.toHaveBeenCalled();
    });
  });

  describe("dispatchIntelligenceCardNotification", () => {
    it("should enqueue a notification job to BullMQ for a standard intelligence card", async () => {
      mockPrisma.tenantMembership.findMany.mockResolvedValue([
        { userId: "user-pm-1" },
      ]);
      mockPrisma.project.findFirst.mockResolvedValue({
        createdBy: "user-owner-1",
      });

      const result = await dispatchIntelligenceCardNotification({
        tenantId,
        projectId,
        cardId,
        title: "Critical Path Delay Detected in Foundation Phase",
        summary:
          "3-day slippage on Task #104 cascades to structural steel framing.",
        severity: "critical",
        isApprovalRequired: false,
      });

      expect(result.queued).toBe(true);
      expect(result.recipientCount).toBe(2);
      expect(result.priority).toBe("urgent");
      expect(result.directFallback).toBe(false);

      expect(mockQueue.add).toHaveBeenCalledWith(
        "process-notifications",
        {
          tenantId,
          userIds: expect.arrayContaining(["user-pm-1", "user-owner-1"]),
          type: "intelligence_card",
          title: "[AI Alert] Critical Path Delay Detected in Foundation Phase",
          message:
            "3-day slippage on Task #104 cascades to structural steel framing.",
          link: `/projects/${projectId}/pillar-ai`,
          priority: "urgent",
          preferenceKey: "notifyProjectUpdates",
        },
        {
          removeOnComplete: true,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
          removeOnFail: { count: 100 },
        },
      );
    });

    it("should format approval-required intelligence cards with distinct title and type", async () => {
      mockPrisma.tenantMembership.findMany.mockResolvedValue([
        { userId: "user-pm-1" },
      ]);
      mockPrisma.project.findFirst.mockResolvedValue(null);

      const result = await dispatchIntelligenceCardNotification({
        tenantId,
        projectId: null,
        cardId,
        title: "Reallocate $15,000 Contingency",
        summary: "Autonomous action exceeds threshold; PM sign-off required.",
        severity: "high",
        isApprovalRequired: true,
        actionType: "REALLOCATE_BUDGET",
      });

      expect(result.queued).toBe(true);
      expect(result.priority).toBe("high");

      expect(mockQueue.add).toHaveBeenCalledWith(
        "process-notifications",
        expect.objectContaining({
          type: "intelligence_card_approval",
          title: "[AI Approval Required] Reallocate $15,000 Contingency",
          link: "/pillar-ai/cards",
          priority: "high",
        }),
        expect.any(Object),
      );
    });

    it("should return early when no recipient stakeholders exist", async () => {
      mockPrisma.tenantMembership.findMany.mockResolvedValue([]);
      mockPrisma.project.findFirst.mockResolvedValue(null);

      const result = await dispatchIntelligenceCardNotification({
        tenantId,
        projectId,
        cardId,
        title: "Low Risk Observation",
        summary: "Weather is clear.",
        severity: "low",
      });

      expect(result.queued).toBe(false);
      expect(result.recipientCount).toBe(0);
      expect(result.reason).toBe("no_recipients");
      expect(mockQueue.add).not.toHaveBeenCalled();
    });

    it("should execute resilient direct in-app DB fallback if BullMQ queue fails", async () => {
      mockPrisma.tenantMembership.findMany.mockResolvedValue([
        { userId: "user-fallback-1" },
        { userId: "user-disabled-2" },
      ]);
      mockPrisma.project.findFirst.mockResolvedValue(null);

      // Simulate BullMQ connection failure
      mockQueue.add.mockRejectedValueOnce(
        new Error("Redis connection refused"),
      );

      // User preferences: user-disabled-2 disabled in-app
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          userId: "user-disabled-2",
          inAppEnabled: false,
          notifyProjectUpdates: true,
        },
      ]);
      mockPrisma.notification.create.mockResolvedValue({
        id: "notif-direct-1",
      });

      const result = await dispatchIntelligenceCardNotification({
        tenantId,
        projectId,
        cardId,
        title: "Resilient Fallback Alert",
        summary: "Direct DB insertion should trigger on queue failure.",
        severity: "medium",
      });

      expect(result.queued).toBe(true);
      expect(result.directFallback).toBe(true);
      expect(result.recipientCount).toBe(1); // Only user-fallback-1 had inAppEnabled

      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          userId: "user-fallback-1",
          type: "intelligence_card",
          title: "[AI Alert] Resilient Fallback Alert",
          link: `/projects/${projectId}/pillar-ai`,
          priority: "normal",
        }),
      });
    });
  });
});
