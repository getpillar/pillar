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

// PII & Secret Detection Patterns
const SSN_PATTERN =
  /\b(?!000|666|9\d{2})\d{3}[-\s]?(?!00)\d{2}[-\s]?(?!0000)\d{4}\b/g;

// Matches credit card candidate numbers (13 to 19 digits with optional spaces or dashes)
const CC_CANDIDATE_PATTERN = /\b(?:\d[ -]*?){13,19}\b/g;

// US & International Phone Numbers (captures (xxx) xxx-xxxx without leaving opening parenthesis)
const PHONE_PATTERN =
  /(?:\+?1[-.\s]?)?(?:\([2-9]\d{2}\)|[2-9]\d{2})[-.\s]?[2-9]\d{2}[-.\s]?\d{4}\b|\b\+(?:[0-9][-.\s]?){7,14}[0-9]\b/g;

// Standard Email Addresses
const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Bank Routing candidate with context
const BANK_ROUTING_CONTEXT_PATTERN =
  /\b(?:routing|aba|transit|bank routing)\s*(?:#|no|number|num)?[:\s]*([0-9]{9})\b/gi;

// Secrets & API Keys
const OPENAI_API_KEY_PATTERN = /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g;
const GOOGLE_API_KEY_PATTERN = /\bAIza[0-9A-Za-z-_]{30,40}\b/g;
const AWS_ACCESS_KEY_PATTERN = /\b(AKIA|ASIA|ABIA)[0-9A-Z]{16}\b/g;
const BEARER_JWT_PATTERN =
  /\bBearer\s+eyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*\b/g;
const PRIVATE_KEY_PATTERN =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;

/**
 * Validates a number sequence using the Luhn mod-10 algorithm.
 * Prevents false positives on construction PO numbers, drawing codes, or item serials.
 */
export function isValidLuhn(digits: string): boolean {
  const clean = digits.replace(/\D/g, "");
  if (clean.length < 13 || clean.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let digit = parseInt(clean.charAt(i), 10);
    if (isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Validates whether a candidate number is a credit card (prefix + Luhn).
 */
export function isValidCreditCard(digits: string): boolean {
  const clean = digits.replace(/\D/g, "");
  if (clean.length < 13 || clean.length > 19) return false;
  // Check Major Industry Identifier prefixes: Visa (4), Mastercard (51-55, 22-27), Amex (34, 37), Discover (6011, 65, 64)
  const hasCardPrefix = /^(?:4|5[1-5]|2[2-7]|3[47]|6(?:011|5|4))/.test(clean);
  if (!hasCardPrefix) return false;
  return isValidLuhn(clean);
}

/**
 * Validates an ABA routing number using the weighted checksum algorithm:
 * (3*(d1+d4+d7) + 7*(d2+d5+d8) + 1*(d3+d6+d9)) % 10 === 0
 */
export function isValidAbaRouting(routing: string): boolean {
  const clean = routing.replace(/\D/g, "");
  if (clean.length !== 9) return false;
  if (clean === "000000000") return false;
  const prefix = parseInt(clean.substring(0, 2), 10);
  if (prefix === 0) return false;
  const d = clean.split("").map((x) => parseInt(x, 10));
  if (d.some(isNaN) || d.length !== 9) return false;
  const [
    d0 = 0,
    d1 = 0,
    d2 = 0,
    d3 = 0,
    d4 = 0,
    d5 = 0,
    d6 = 0,
    d7 = 0,
    d8 = 0,
  ] = d;
  const checksum =
    (3 * (d0 + d3 + d6) + 7 * (d1 + d4 + d7) + 1 * (d2 + d5 + d8)) % 10;
  return checksum === 0;
}

export interface ContentFilterOptions {
  strict?: boolean;
  redactPii?: boolean;
  redactSecrets?: boolean;
}

export interface ContentFilterResult {
  filteredText: string;
  hasPii: boolean;
  hasSecrets: boolean;
  detectedTypes: string[];
  matchCount: number;
}

/**
 * Enterprise PII & Secret output filtering for LLM reasoning text.
 * Inspects outputs, redacts sensitive tokens, and reports detection metadata.
 */
export function filterOutputContent(
  text: string,
  options: ContentFilterOptions = {},
): ContentFilterResult {
  if (!text) {
    return {
      filteredText: "",
      hasPii: false,
      hasSecrets: false,
      detectedTypes: [],
      matchCount: 0,
    };
  }

  const { strict = false, redactPii = true, redactSecrets = true } = options;
  let filteredText = text;
  const detectedTypes = new Set<string>();
  let matchCount = 0;

  // 1. Secrets & Credentials Detection
  if (redactSecrets) {
    if (PRIVATE_KEY_PATTERN.test(filteredText)) {
      detectedTypes.add("PRIVATE_KEY");
      filteredText = filteredText.replace(
        PRIVATE_KEY_PATTERN,
        "[REDACTED_PRIVATE_KEY]",
      );
      matchCount++;
    }

    if (BEARER_JWT_PATTERN.test(filteredText)) {
      detectedTypes.add("BEARER_TOKEN");
      filteredText = filteredText.replace(
        BEARER_JWT_PATTERN,
        "[REDACTED_TOKEN]",
      );
      matchCount++;
    }

    if (OPENAI_API_KEY_PATTERN.test(filteredText)) {
      detectedTypes.add("OPENAI_API_KEY");
      filteredText = filteredText.replace(
        OPENAI_API_KEY_PATTERN,
        "[REDACTED_API_KEY]",
      );
      matchCount++;
    }

    if (GOOGLE_API_KEY_PATTERN.test(filteredText)) {
      detectedTypes.add("GOOGLE_API_KEY");
      filteredText = filteredText.replace(
        GOOGLE_API_KEY_PATTERN,
        "[REDACTED_API_KEY]",
      );
      matchCount++;
    }

    if (AWS_ACCESS_KEY_PATTERN.test(filteredText)) {
      detectedTypes.add("AWS_ACCESS_KEY");
      filteredText = filteredText.replace(
        AWS_ACCESS_KEY_PATTERN,
        "[REDACTED_API_KEY]",
      );
      matchCount++;
    }
  }

  // 2. Personally Identifiable Information (PII) Detection
  if (redactPii) {
    // SSN
    if (SSN_PATTERN.test(filteredText)) {
      detectedTypes.add("SSN");
      filteredText = filteredText.replace(SSN_PATTERN, "[REDACTED_SSN]");
      matchCount++;
    }

    // Credit Card (with prefix and Luhn check)
    filteredText = filteredText.replace(CC_CANDIDATE_PATTERN, (match) => {
      const cleanDigits = match.replace(/\D/g, "");
      if (isValidCreditCard(cleanDigits)) {
        detectedTypes.add("CREDIT_CARD");
        matchCount++;
        return "[REDACTED_CREDIT_CARD]";
      }
      return match;
    });

    // Bank Routing Context
    filteredText = filteredText.replace(
      BANK_ROUTING_CONTEXT_PATTERN,
      (match, routingNum) => {
        if (isValidAbaRouting(routingNum)) {
          detectedTypes.add("BANK_ROUTING_NUMBER");
          matchCount++;
          return match.replace(routingNum, "[REDACTED_BANK_ROUTING]");
        }
        return match;
      },
    );

    // Email
    if (EMAIL_PATTERN.test(filteredText)) {
      detectedTypes.add("EMAIL");
      filteredText = filteredText.replace(EMAIL_PATTERN, "[REDACTED_EMAIL]");
      matchCount++;
    }

    // Phone
    if (PHONE_PATTERN.test(filteredText)) {
      detectedTypes.add("PHONE_NUMBER");
      filteredText = filteredText.replace(PHONE_PATTERN, "[REDACTED_PHONE]");
      matchCount++;
    }
  }

  const piiTypes = [
    "SSN",
    "CREDIT_CARD",
    "BANK_ROUTING_NUMBER",
    "EMAIL",
    "PHONE_NUMBER",
  ];
  const secretTypes = [
    "PRIVATE_KEY",
    "BEARER_TOKEN",
    "OPENAI_API_KEY",
    "GOOGLE_API_KEY",
    "AWS_ACCESS_KEY",
  ];

  const hasPii = Array.from(detectedTypes).some((t) => piiTypes.includes(t));
  const hasSecrets = Array.from(detectedTypes).some((t) =>
    secretTypes.includes(t),
  );

  if (strict && (hasPii || hasSecrets)) {
    throw new Error(
      `Guardrail Output Filter Violation: Detected sensitive ${Array.from(
        detectedTypes,
      ).join(", ")} in AI output.`,
    );
  }

  return {
    filteredText,
    hasPii,
    hasSecrets,
    detectedTypes: Array.from(detectedTypes),
    matchCount,
  };
}

/**
 * Deep recursive sanitization of structured objects (such as IntelligenceCard analysis payloads).
 */
export function filterObjectContent<T>(
  target: T,
  options: ContentFilterOptions = {},
): {
  filteredObj: T;
  hasPii: boolean;
  hasSecrets: boolean;
  detectedTypes: string[];
  matchCount: number;
} {
  const allDetectedTypes = new Set<string>();
  let totalMatches = 0;

  function recurse(value: unknown): unknown {
    if (typeof value === "string") {
      const result = filterOutputContent(value, options);
      if (result.matchCount > 0) {
        result.detectedTypes.forEach((t) => allDetectedTypes.add(t));
        totalMatches += result.matchCount;
      }
      return result.filteredText;
    }

    if (Array.isArray(value)) {
      return value.map(recurse);
    }

    if (value && typeof value === "object") {
      const copy: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        copy[k] = recurse(v);
      }
      return copy;
    }

    return value;
  }

  const filteredObj = recurse(target) as T;
  const piiTypes = [
    "SSN",
    "CREDIT_CARD",
    "BANK_ROUTING_NUMBER",
    "EMAIL",
    "PHONE_NUMBER",
  ];
  const secretTypes = [
    "PRIVATE_KEY",
    "BEARER_TOKEN",
    "OPENAI_API_KEY",
    "GOOGLE_API_KEY",
    "AWS_ACCESS_KEY",
  ];

  const hasPii = Array.from(allDetectedTypes).some((t) => piiTypes.includes(t));
  const hasSecrets = Array.from(allDetectedTypes).some((t) =>
    secretTypes.includes(t),
  );

  return {
    filteredObj,
    hasPii,
    hasSecrets,
    detectedTypes: Array.from(allDetectedTypes),
    matchCount: totalMatches,
  };
}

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
