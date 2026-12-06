import fp from "fastify-plugin";
import xss from "xss";

const EXEMPT_BODY_CREDENTIAL_KEYS = new Set([
  "password",
  "currentPassword",
  "newPassword",
  "confirmPassword",
  "oldPassword",
]);

/**
 * Recursively sanitizes object properties by running strings through an XSS filter.
 * Deeply nested objects and arrays are traversed.
 * Raw credential fields in request bodies (e.g., passwords containing `<`, `>`, `&`)
 * are preserved verbatim so hashing/verification is never corrupted.
 */
const sanitizeValue = (
  value: unknown,
  exemptCredentialKeys = false,
  key?: string,
): unknown => {
  if (
    exemptCredentialKeys &&
    key &&
    EXEMPT_BODY_CREDENTIAL_KEYS.has(key) &&
    typeof value === "string"
  ) {
    return value;
  }
  if (typeof value === "string") {
    // Basic xss filter strips malicious HTML/script tags but allows safe formatting tags
    return xss(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, exemptCredentialKeys));
  }
  if (value !== null && typeof value === "object") {
    // Exclude special objects like Dates or Buffers from traversal if needed,
    // but in raw JSON requests, body is typically plain objects.
    const obj = value as Record<string, unknown>;
    const sanitizedObj: Record<string, unknown> = {};
    for (const [entryKey, val] of Object.entries(obj)) {
      // eslint-disable-next-line security/detect-object-injection
      sanitizedObj[entryKey] = sanitizeValue(
        val,
        exemptCredentialKeys,
        entryKey,
      );
    }
    return sanitizedObj;
  }
  return value;
};

/**
 * Global Fastify plugin to recursively sanitize `request.body` and `request.query`
 * against Cross-Site Scripting (XSS) attacks before route validation logic occurs.
 */
export const xssSanitizerPlugin = fp(async (fastify) => {
  fastify.addHook("preValidation", async (request) => {
    if (request.body) {
      request.body = sanitizeValue(request.body, true);
    }
    if (request.query) {
      request.query = sanitizeValue(request.query, false);
    }
  });
});
