import { describe, it, expect } from "vitest";
import {
  paginationQuerySchema,
  listQuerySchema,
  idParamSchema,
} from "@/common/schemas/common.schema.js";

describe("Common Schemas", () => {
  describe("paginationQuerySchema", () => {
    it("should use defaults when empty", () => {
      const result = paginationQuerySchema.parse({});
      expect(result).toEqual({ page: 1, limit: 20 });
    });

    it("should parse string values to numbers", () => {
      const result = paginationQuerySchema.parse({ page: "2", limit: "50" });
      expect(result).toEqual({ page: 2, limit: 50 });
    });

    it("should reject negative page numbers", () => {
      expect(() => paginationQuerySchema.parse({ page: "-1" })).toThrow();
      expect(() => paginationQuerySchema.parse({ page: "0" })).toThrow();
    });

    it("should reject limits over 100", () => {
      expect(() => paginationQuerySchema.parse({ limit: "101" })).toThrow();
    });

    it("should reject non-numeric input", () => {
      expect(() => paginationQuerySchema.parse({ page: "abc" })).toThrow();
    });
  });

  describe("listQuerySchema", () => {
    it("should accept search and status along with pagination", () => {
      const result = listQuerySchema.parse({
        page: "1",
        search: "hello",
        status: "active",
      });
      expect(result).toEqual({
        page: 1,
        limit: 20,
        search: "hello",
        status: "active",
      });
    });
  });

  describe("idParamSchema", () => {
    it("should accept valid UUIDs", () => {
      const uuid = "123e4567-e89b-12d3-a456-426614174000";
      const result = idParamSchema.parse({ id: uuid });
      expect(result).toEqual({ id: uuid });
    });

    it("should reject invalid UUIDs", () => {
      expect(() => idParamSchema.parse({ id: "12345" })).toThrow(
        /Invalid resource ID/,
      );
    });

    it("should reject missing ID", () => {
      expect(() => idParamSchema.parse({})).toThrow();
    });
  });
});
