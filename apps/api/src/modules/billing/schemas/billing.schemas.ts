import { z } from "zod";
import { serverConfig } from "@pillar/config";

/**
 * Validates that a redirect URL is either a safe relative path or belongs to the trusted frontend origin.
 * Defends against open redirect attacks (CWE-601).
 */
export function isAllowedRedirectUrl(urlStr: string): boolean {
  if (!urlStr || typeof urlStr !== "string") return false;
  const trimmed = urlStr.trim();

  // Allow relative paths (disallow protocol-relative // and backslashes)
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\")
  ) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }

    const trustedOrigin = new URL(serverConfig.frontendUrl).origin;
    if (parsed.origin === trustedOrigin) {
      return true;
    }

    // Permit localhost and 127.0.0.1 origins in dev/test environments
    if (serverConfig.isDev || serverConfig.isTest) {
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

export const safeRedirectUrlSchema = z
  .string()
  .trim()
  .refine((url) => isAllowedRedirectUrl(url), {
    message:
      "Redirect URL must be a relative path or match the trusted application origin",
  });

export const createCheckoutSessionSchema = z.object({
  targetTier: z.enum(["PROFESSIONAL", "ENTERPRISE"]),
  successUrl: safeRedirectUrlSchema.optional(),
  cancelUrl: safeRedirectUrlSchema.optional(),
});

export type CreateCheckoutSessionInput = z.infer<
  typeof createCheckoutSessionSchema
>;

export const createPortalSessionSchema = z.object({
  returnUrl: safeRedirectUrlSchema.optional(),
});

export type CreatePortalSessionInput = z.infer<
  typeof createPortalSessionSchema
>;

export const getInvoicesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(24).optional(),
});

export type GetInvoicesQueryInput = z.infer<typeof getInvoicesQuerySchema>;
