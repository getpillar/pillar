import { z } from "zod";
import { CustomerLoginSchema, CustomerRegisterSchema } from "@pillar/shared";

export const customerLoginSchema = CustomerLoginSchema;
export type CustomerLoginInput = z.infer<typeof customerLoginSchema>;

export const customerRegisterSchema = CustomerRegisterSchema;
export type CustomerRegisterInput = z.infer<typeof customerRegisterSchema>;

export const customerMeResponseSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string().nullable().optional(),
  profilePicture: z.string().nullable().optional(),
  tenantId: z.string().uuid(),
  tenantName: z.string().optional(),
  tenantSlug: z.string().optional(),
  isActive: z.boolean(),
  lastLoginAt: z.union([z.date(), z.string()]).nullable().optional(),
  createdAt: z.union([z.date(), z.string()]),
  updatedAt: z.union([z.date(), z.string()]),
});
export type CustomerMeResponse = z.infer<typeof customerMeResponseSchema>;

export const customerAuthTags = ["Customer Auth"];

export const customerLoginRouteSchema = {
  tags: customerAuthTags,
  summary: "Authenticate customer and return access token",
  body: customerLoginSchema,
};

export const customerRegisterRouteSchema = {
  tags: customerAuthTags,
  summary: "Register new customer account under tenant",
  body: customerRegisterSchema,
};

export const customerMeRouteSchema = {
  tags: customerAuthTags,
  summary:
    "Get current authenticated customer profile and active tenant context",
};
