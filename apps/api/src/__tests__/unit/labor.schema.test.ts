import { describe, it, expect } from "vitest";
import {
  workerSkillParamsSchema,
  workerIdParamSchema,
  entryIdParamSchema,
} from "@/modules/labor/schemas/labor.schema.js";

describe("Labor Route Parameter Schemas", () => {
  const validUuid1 = "11111111-1111-1111-1111-111111111111";
  const validUuid2 = "22222222-2222-2222-2222-222222222222";

  describe("workerSkillParamsSchema", () => {
    it("accepts valid UUIDs for both worker id and skillId", () => {
      const result = workerSkillParamsSchema.parse({
        id: validUuid1,
        skillId: validUuid2,
      });

      expect(result.id).toBe(validUuid1);
      expect(result.skillId).toBe(validUuid2);
    });

    it("rejects non-UUID worker id", () => {
      expect(() =>
        workerSkillParamsSchema.parse({
          id: "not-a-uuid",
          skillId: validUuid2,
        }),
      ).toThrow(/Invalid worker ID/);
    });

    it("rejects non-UUID skillId", () => {
      expect(() =>
        workerSkillParamsSchema.parse({
          id: validUuid1,
          skillId: "malicious-injection-string",
        }),
      ).toThrow(/Invalid skill ID/);
    });

    it("rejects empty or missing parameters", () => {
      expect(() => workerSkillParamsSchema.parse({})).toThrow();
      expect(() =>
        workerSkillParamsSchema.parse({ id: "", skillId: "" }),
      ).toThrow();
    });
  });

  describe("workerIdParamSchema (Point 2.2)", () => {
    it("accepts valid UUID workerId", () => {
      const result = workerIdParamSchema.parse({ workerId: validUuid1 });
      expect(result.workerId).toBe(validUuid1);
    });

    it("rejects non-UUID workerId", () => {
      expect(() =>
        workerIdParamSchema.parse({ workerId: "bad-worker-123" }),
      ).toThrow(/Invalid worker ID/);
    });

    it("rejects missing workerId", () => {
      expect(() => workerIdParamSchema.parse({})).toThrow();
    });
  });

  describe("entryIdParamSchema (Point 3.2)", () => {
    it("accepts valid UUID entryId", () => {
      const result = entryIdParamSchema.parse({ entryId: validUuid2 });
      expect(result.entryId).toBe(validUuid2);
    });

    it("rejects non-UUID entryId", () => {
      expect(() =>
        entryIdParamSchema.parse({ entryId: "clock-out-entry-1" }),
      ).toThrow(/Invalid entry ID/);
    });

    it("rejects missing entryId", () => {
      expect(() => entryIdParamSchema.parse({})).toThrow();
    });
  });
});
