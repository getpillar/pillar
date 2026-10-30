import { describe, it, expect } from "vitest";
import {
  workerSkillParamsSchema,
  workerIdParamSchema,
  entryIdParamSchema,
  shiftDateQuerySchema,
  availabilityQuerySchema,
  weeklySummaryQuerySchema,
  listWorkersQuerySchema,
  projectTimecardsQuerySchema,
} from "@/modules/labor/schemas/labor.schema.js";

describe("Labor Route Parameter & Query Schemas", () => {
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

  describe("entryIdParamSchema", () => {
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

  describe("shiftDateQuerySchema", () => {
    it("accepts valid ISO datetime and YYYY-MM-DD date strings", () => {
      const result1 = shiftDateQuerySchema.parse({
        startDate: "2026-09-01T08:00:00.000Z",
        endDate: "2026-09-30T17:00:00.000Z",
      });
      expect(result1.startDate).toBe("2026-09-01T08:00:00.000Z");
      expect(result1.endDate).toBe("2026-09-30T17:00:00.000Z");

      const result2 = shiftDateQuerySchema.parse({
        startDate: "2026-09-01",
        endDate: "2026-09-30",
      });
      expect(result2.startDate).toBe("2026-09-01");
      expect(result2.endDate).toBe("2026-09-30");
    });

    it("accepts empty query parameters as optional", () => {
      const result = shiftDateQuerySchema.parse({});
      expect(result.startDate).toBeUndefined();
      expect(result.endDate).toBeUndefined();
    });

    it("rejects invalid date strings", () => {
      expect(() =>
        shiftDateQuerySchema.parse({ startDate: "invalid-date" }),
      ).toThrow(/Invalid/);
      expect(() =>
        shiftDateQuerySchema.parse({ endDate: "32/13/2026" }),
      ).toThrow(/Invalid/);
    });
  });

  describe("availabilityQuerySchema (Point 4.2)", () => {
    it("accepts valid date and optional trade", () => {
      const result = availabilityQuerySchema.parse({
        date: "2026-10-15",
        trade: "Carpentry",
      });
      expect(result.date).toBe("2026-10-15");
      expect(result.trade).toBe("Carpentry");
    });

    it("accepts valid ISO datetime string for date", () => {
      const result = availabilityQuerySchema.parse({
        date: "2026-10-15T00:00:00.000Z",
      });
      expect(result.date).toBe("2026-10-15T00:00:00.000Z");
      expect(result.trade).toBeUndefined();
    });

    it("rejects missing or empty date", () => {
      expect(() => availabilityQuerySchema.parse({})).toThrow(
        /date is required/,
      );
      expect(() => availabilityQuerySchema.parse({ date: "" })).toThrow(
        /date is required/,
      );
    });

    it("rejects invalid date format", () => {
      expect(() => availabilityQuerySchema.parse({ date: "tomorrow" })).toThrow(
        /Invalid/,
      );
    });
  });

  describe("weeklySummaryQuerySchema (Point 3.3)", () => {
    it("accepts valid UUID projectId", () => {
      const result = weeklySummaryQuerySchema.parse({ projectId: validUuid1 });
      expect(result.projectId).toBe(validUuid1);
    });

    it("accepts empty query (projectId is optional)", () => {
      const result = weeklySummaryQuerySchema.parse({});
      expect(result.projectId).toBeUndefined();
    });

    it("rejects non-UUID projectId", () => {
      expect(() =>
        weeklySummaryQuerySchema.parse({ projectId: "invalid-project-id" }),
      ).toThrow(/Invalid project ID/);
    });
  });

  describe("listWorkersQuerySchema", () => {
    it("provides default page and limit", () => {
      const result = listWorkersQuerySchema.parse({});
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.trade).toBeUndefined();
      expect(result.search).toBeUndefined();
    });

    it("parses page and limit from strings and bounds limit", () => {
      const result = listWorkersQuerySchema.parse({
        page: "3",
        limit: "50",
        trade: "Electrical",
        search: "Carlos",
      });
      expect(result.page).toBe(3);
      expect(result.limit).toBe(50);
      expect(result.trade).toBe("Electrical");
      expect(result.search).toBe("Carlos");
    });

    it("rejects invalid page or limit", () => {
      expect(() => listWorkersQuerySchema.parse({ page: "0" })).toThrow();
      expect(() => listWorkersQuerySchema.parse({ limit: "150" })).toThrow();
      expect(() => listWorkersQuerySchema.parse({ page: "-1" })).toThrow();
    });
  });

  describe("projectTimecardsQuerySchema", () => {
    it("provides default page and limit and accepts optional status and workerId", () => {
      const result = projectTimecardsQuerySchema.parse({
        status: "approved",
        workerId: validUuid1,
      });
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.status).toBe("approved");
      expect(result.workerId).toBe(validUuid1);
    });

    it("rejects non-UUID workerId", () => {
      expect(() =>
        projectTimecardsQuerySchema.parse({ workerId: "invalid-uuid" }),
      ).toThrow(/Invalid worker ID/);
    });
  });
});
