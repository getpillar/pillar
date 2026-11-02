import { describe, it, expect } from "vitest";
import {
  userIdParamSchema,
  streamQuerySchema,
  notificationListQuerySchema,
  notificationPreferenceSchema,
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

  describe("notificationPreferenceSchema (Point 5.1 & 5.7)", () => {
    it("accepts valid preference updates", () => {
      const result = notificationPreferenceSchema.parse({
        inAppEnabled: true,
        emailEnabled: false,
        digestFrequency: "daily",
        notifyTaskAssigned: true,
      });
      expect(result.inAppEnabled).toBe(true);
      expect(result.emailEnabled).toBe(false);
      expect(result.digestFrequency).toBe("daily");
      expect(result.notifyTaskAssigned).toBe(true);
    });

    it("rejects invalid digestFrequency enum", () => {
      expect(() =>
        notificationPreferenceSchema.parse({ digestFrequency: "hourly" }),
      ).toThrow();
    });
  });
});
