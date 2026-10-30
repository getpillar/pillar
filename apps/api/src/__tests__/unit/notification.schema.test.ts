import { describe, it, expect } from "vitest";
import {
  userIdParamSchema,
  streamQuerySchema,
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
});
