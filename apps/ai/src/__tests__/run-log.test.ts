import { describe, it, expect } from "vitest";
import { computePromptHash } from "../domain/prompt-hash.js";

describe("Prompt Hash & Run Log Versioning (Tasks 9 & 10)", () => {
  it("should compute a deterministic 16-character SHA-256 hash for a prompt string", () => {
    const prompt1 = "Analyze domain event TASK_DELAYED for project_123";
    const hash1 = computePromptHash(prompt1);
    const hash2 = computePromptHash(prompt1);

    expect(hash1).toHaveLength(16);
    expect(hash1).toBe(hash2);
  });

  it("should generate different hashes for distinct prompts", () => {
    const hashA = computePromptHash("Prompt A for event 1");
    const hashB = computePromptHash("Prompt B for event 2");

    expect(hashA).not.toBe(hashB);
  });

  it("should handle empty prompt input gracefully", () => {
    const emptyHash = computePromptHash("");
    expect(emptyHash).toBe("empty_prompt");
  });
});
