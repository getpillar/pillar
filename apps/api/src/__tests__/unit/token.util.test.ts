import { describe, it, expect } from "vitest";
import { hashToken } from "../../common/utils/token.util.js";

describe("Token Utils", () => {
  describe("hashToken", () => {
    it("should generate a deterministic SHA-256 hash", () => {
      const input = "test-token-123";
      const result1 = hashToken(input);
      const result2 = hashToken(input);
      
      expect(result1).toBe(result2);
      expect(result1).toHaveLength(64); // SHA-256 hex is 64 chars
    });

    it("should generate different hashes for different inputs", () => {
      expect(hashToken("token1")).not.toBe(hashToken("token2"));
    });
  });
});
