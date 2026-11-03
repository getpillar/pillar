import { describe, it, expect } from "vitest";
import {
  userIdParamSchema,
  streamQuerySchema,
  notificationListQuerySchema,
  notificationPreferenceSchema,
  replaceNotificationPreferenceSchema,
  patchNotificationPreferenceSchema,
} from "@/modules/notifications/schemas/notification.schema.js";

describe("Notification Schemas", () => {
  const validUserId = "11111111-1111-1111-1111-111111111111";

  describe("userIdParamSchema", () => {
    it("accepts a valid UUID userId", () => {
      const result = userIdParamSchema.parse({ userId: validUserId });
      expect(result.userId).toBe(validUserId);
    });

    it("rejects non-UUID string", () => {
      expect(() =>
        userIdParamSchema.parse({ userId: "non-uuid-user" }),
      ).toThrow(/Invalid user ID/);
    });

    it("rejects empty string", () => {
      expect(() => userIdParamSchema.parse({ userId: "" })).toThrow(
        /Invalid user ID/,
      );
    });

    it("rejects missing userId parameter", () => {
      expect(() => userIdParamSchema.parse({})).toThrow();
    });
  });

  describe("streamQuerySchema", () => {
    it("accepts valid ticket and lastEventId", () => {
      const result = streamQuerySchema.parse({
        ticket: "valid-stream-ticket-abc-123",
        lastEventId: "evt-999",
      });
      expect(result.ticket).toBe("valid-stream-ticket-abc-123");
      expect(result.lastEventId).toBe("evt-999");
    });

    it("accepts empty query parameters (both are optional)", () => {
      const result = streamQuerySchema.parse({});
      expect(result.ticket).toBeUndefined();
      expect(result.lastEventId).toBeUndefined();
    });

    it("rejects empty ticket string when provided", () => {
      expect(() => streamQuerySchema.parse({ ticket: "" })).toThrow();
    });

    it("rejects ticket exceeding 128 characters", () => {
      const longTicket = "a".repeat(129);
      expect(() => streamQuerySchema.parse({ ticket: longTicket })).toThrow();
    });
  });

  describe("notificationListQuerySchema (Point 5.1 & 5.7)", () => {
    it("accepts valid query parameters and coerces page and limit", () => {
      const result = notificationListQuerySchema.parse({
        status: "unread",
        priority: "urgent",
        page: "2",
        limit: "50",
      });
      expect(result.status).toBe("unread");
      expect(result.priority).toBe("urgent");
      expect(result.page).toBe(2);
      expect(result.limit).toBe(50);
    });

    it("accepts empty query parameters as optional", () => {
      const result = notificationListQuerySchema.parse({});
      expect(result.status).toBeUndefined();
      expect(result.priority).toBeUndefined();
      expect(result.page).toBeUndefined();
      expect(result.limit).toBeUndefined();
    });

    it("rejects invalid status or priority values", () => {
      expect(() =>
        notificationListQuerySchema.parse({ status: "invalid_status" }),
      ).toThrow();
      expect(() =>
        notificationListQuerySchema.parse({ priority: "critical" }),
      ).toThrow();
    });

    it("rejects non-positive page or limit > 100", () => {
      expect(() => notificationListQuerySchema.parse({ page: "0" })).toThrow();
      expect(() =>
        notificationListQuerySchema.parse({ limit: "150" }),
      ).toThrow();
    });
  });

  describe("replaceNotificationPreferenceSchema (Point 5.5 & 5.6 - Full Replacement)", () => {
    const validFullPayload = {
      inAppEnabled: true,
      emailEnabled: false,
      digestFrequency: "daily" as const,
      notifyTaskAssigned: true,
      notifyRfiAssigned: false,
      notifyRfiResponse: true,
      notifyProjectUpdates: false,
      notifyBudgetAlerts: true,
      notifyDocumentApproval: true,
      notifyChangeOrder: false,
      notifySafetyIncident: true,
      notifyEquipmentStatus: false,
      notifySubmittalWorkflow: true,
    };

    it("accepts a complete valid payload", () => {
      const result =
        replaceNotificationPreferenceSchema.parse(validFullPayload);
      expect(result).toEqual(validFullPayload);
    });

    it("rejects when inAppEnabled is missing", () => {
      const { inAppEnabled: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when emailEnabled is missing", () => {
      const { emailEnabled: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when digestFrequency is missing", () => {
      const { digestFrequency: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyTaskAssigned is missing", () => {
      const { notifyTaskAssigned: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyRfiAssigned is missing", () => {
      const { notifyRfiAssigned: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyRfiResponse is missing", () => {
      const { notifyRfiResponse: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyProjectUpdates is missing", () => {
      const { notifyProjectUpdates: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyBudgetAlerts is missing (Point 5.6)", () => {
      const { notifyBudgetAlerts: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyDocumentApproval is missing (Point 5.6)", () => {
      const { notifyDocumentApproval: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyChangeOrder is missing (Point 5.6)", () => {
      const { notifyChangeOrder: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifySafetyIncident is missing (Point 5.6)", () => {
      const { notifySafetyIncident: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifyEquipmentStatus is missing (Point 5.6)", () => {
      const { notifyEquipmentStatus: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects when notifySubmittalWorkflow is missing (Point 5.6)", () => {
      const { notifySubmittalWorkflow: _, ...rest } = validFullPayload;
      expect(() => replaceNotificationPreferenceSchema.parse(rest)).toThrow();
    });

    it("rejects invalid digestFrequency enum in full replacement", () => {
      expect(() =>
        replaceNotificationPreferenceSchema.parse({
          ...validFullPayload,
          digestFrequency: "hourly",
        }),
      ).toThrow();
    });

    it("rejects non-boolean types", () => {
      expect(() =>
        replaceNotificationPreferenceSchema.parse({
          ...validFullPayload,
          inAppEnabled: "yes",
        }),
      ).toThrow();
    });
  });

  describe("patchNotificationPreferenceSchema / notificationPreferenceSchema (Point 5.5 & 5.6 - Partial Update)", () => {
    it("maintains notificationPreferenceSchema as alias to patchNotificationPreferenceSchema", () => {
      expect(notificationPreferenceSchema).toBe(
        patchNotificationPreferenceSchema,
      );
    });

    it("accepts valid partial preference updates including the 6 new flags (Point 5.6)", () => {
      const result = patchNotificationPreferenceSchema.parse({
        inAppEnabled: true,
        emailEnabled: false,
        digestFrequency: "daily",
        notifyTaskAssigned: true,
        notifyBudgetAlerts: false,
        notifyDocumentApproval: true,
        notifyChangeOrder: false,
        notifySafetyIncident: true,
        notifyEquipmentStatus: false,
        notifySubmittalWorkflow: true,
      });
      expect(result.inAppEnabled).toBe(true);
      expect(result.emailEnabled).toBe(false);
      expect(result.digestFrequency).toBe("daily");
      expect(result.notifyTaskAssigned).toBe(true);
      expect(result.notifyBudgetAlerts).toBe(false);
      expect(result.notifyDocumentApproval).toBe(true);
      expect(result.notifyChangeOrder).toBe(false);
      expect(result.notifySafetyIncident).toBe(true);
      expect(result.notifyEquipmentStatus).toBe(false);
      expect(result.notifySubmittalWorkflow).toBe(true);
      expect(result.notifyRfiAssigned).toBeUndefined();
    });

    it("accepts an empty object for partial updates", () => {
      const result = patchNotificationPreferenceSchema.parse({});
      expect(result).toEqual({});
    });

    it("accepts a single field update for newly added flags", () => {
      const result = patchNotificationPreferenceSchema.parse({
        notifyBudgetAlerts: false,
      });
      expect(result).toEqual({ notifyBudgetAlerts: false });
    });

    it("rejects invalid digestFrequency enum", () => {
      expect(() =>
        patchNotificationPreferenceSchema.parse({ digestFrequency: "hourly" }),
      ).toThrow();
    });
  });
});
