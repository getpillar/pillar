import { z } from "zod";
import type { RecommendedActionType } from "@pillar/shared";

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /disregard\s+(all\s+)?prior\s+prompts/i,
  /<\|im_start\|>/i,
  /<\|im_end\|>/i,
  /system:\s*you\s+are/i,
  /override\s+system\s+prompt/i,
];

const ALLOWED_ACTION_TYPES: RecommendedActionType[] = [
  "EXPEDITE_PO",
  "RESEQUENCE_SCHEDULE",
  "REALLOCATE_BUDGET",
  "REQUEST_RFI_ESCALATION",
  "SCHEDULE_SAFETY_INSPECTION",
];

export function sanitizeInputText(text: string): string {
  if (!text) return "";
  let sanitized = text;

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    sanitized = sanitized.replace(
      pattern,
      "[REDACTED_PROMPT_INJECTION_ATTEMPT]",
    );
  }

  return `<untrusted_content>${sanitized}</untrusted_content>`;
}

export function sanitizePayload<T extends Record<string, unknown>>(
  payload: T,
): T {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(payload)) {
    if (typeof value === "string") {
      result[key] = sanitizeInputText(value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      result[key] = sanitizePayload(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }

  return result as T;
}

export function validateOutput<T>(data: unknown, schema: z.ZodSchema<T>): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`Guardrail Validation Failed: ${result.error.message}`);
  }
  return result.data;
}

export function enforceActionPolicy(type: string): boolean {
  return ALLOWED_ACTION_TYPES.includes(type as RecommendedActionType);
}
