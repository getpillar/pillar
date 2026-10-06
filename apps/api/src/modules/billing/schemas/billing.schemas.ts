import { z } from "zod";

export const createCheckoutSessionSchema = z.object({
  targetTier: z.enum(["PROFESSIONAL", "ENTERPRISE"]),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

export type CreateCheckoutSessionInput = z.infer<
  typeof createCheckoutSessionSchema
>;

export const createPortalSessionSchema = z.object({
  returnUrl: z.string().url().optional(),
});

export type CreatePortalSessionInput = z.infer<
  typeof createPortalSessionSchema
>;
