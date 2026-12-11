import { z } from "zod";
import {
  createScimTokenSchema,
  createSsoProviderSchema,
  createVerifiedDomainSchema,
  ssoAssignableRoleSchema,
  ssoExchangeSchema,
  updateSsoProviderSchema,
} from "@pillar/shared";

export {
  createScimTokenSchema,
  createSsoProviderSchema,
  createVerifiedDomainSchema,
  ssoAssignableRoleSchema,
  ssoExchangeSchema,
  updateSsoProviderSchema,
};

export const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

export const providerIdParamSchema = z.object({
  providerId: z.string().uuid(),
});

export const ssoDiscoverQuerySchema = z
  .object({
    email: z.string().trim().email().optional(),
    slug: z.string().trim().min(1).max(100).optional(),
  })
  .refine((v) => Boolean(v.email || v.slug), {
    message: "Provide email or workspace slug to discover SSO",
  });

export const oidcCallbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

export const samlAcsBodySchema = z.object({
  SAMLResponse: z.string().min(1),
  RelayState: z.string().optional(),
});

export const scimListQuerySchema = z.object({
  filter: z.string().max(500).optional(),
  startIndex: z.coerce.number().int().min(1).default(1),
  count: z.coerce.number().int().min(1).max(100).default(50),
});

export const scimCreateUserSchema = z.object({
  schemas: z.array(z.string()).optional(),
  externalId: z.string().trim().max(255).optional(),
  userName: z.string().trim().email(),
  active: z.boolean().default(true),
  displayName: z.string().trim().max(255).optional(),
  name: z
    .object({
      formatted: z.string().trim().max(255).optional(),
      givenName: z.string().trim().max(120).optional(),
      familyName: z.string().trim().max(120).optional(),
    })
    .optional(),
  emails: z
    .array(
      z.object({
        value: z.string().trim().email(),
        type: z.string().optional(),
        primary: z.boolean().optional(),
      }),
    )
    .optional(),
  roles: z
    .array(
      z.object({
        value: z.string().trim(),
        display: z.string().optional(),
        primary: z.boolean().optional(),
      }),
    )
    .optional(),
});

export const scimReplaceUserSchema = scimCreateUserSchema;

export const scimPatchSchema = z.object({
  schemas: z.array(z.string()).optional(),
  Operations: z
    .array(
      z.object({
        op: z.enum(["add", "replace", "remove", "Add", "Replace", "Remove"]),
        path: z.string().max(255).optional(),
        value: z.unknown().optional(),
      }),
    )
    .min(1),
});

export const scimGroupIdParamSchema = z.object({
  id: z.string().trim().min(1).max(100),
});
