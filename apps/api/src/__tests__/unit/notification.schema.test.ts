import { describe, it, expect } from "vitest";
import { userIdParamSchema } from "@/modules/notifications/schemas/notification.schema.js";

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
});
