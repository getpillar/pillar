import crypto from "node:crypto";

/**
 * Computes a deterministic 16-character SHA-256 hex hash of an LLM prompt string for prompt versioning and run auditing.
 */
export function computePromptHash(prompt: string): string {
  if (!prompt) return "empty_prompt";
  return crypto.createHash("sha256").update(prompt).digest("hex").slice(0, 16);
}
