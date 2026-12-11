import { z } from "zod";
import { Role } from "./auth.types";

export const SsoProviderType = {
  OIDC: "oidc",
  SAML: "saml",
} as const;

export type SsoProviderType =
  (typeof SsoProviderType)[keyof typeof SsoProviderType];

export const VerifiedDomainStatus = {
  PENDING: "pending",
  VERIFIED: "verified",
} as const;

export type VerifiedDomainStatus =
  (typeof VerifiedDomainStatus)[keyof typeof VerifiedDomainStatus];

/**
 * Roles allowed via JIT / SCIM provisioning.
 * Tenant ownership ("owner") is intentionally excluded from automated IdP role mapping.
 */
export const SSO_ASSIGNABLE_ROLES = [
  Role.Admin,
  Role.Manager,
  Role.Member,
  Role.Viewer,
] as const;

export type SsoAssignableRole = (typeof SSO_ASSIGNABLE_ROLES)[number];

export const ssoAssignableRoleSchema = z.enum(SSO_ASSIGNABLE_ROLES);

export const groupRoleMappingSchema = z.record(
  z.string().min(1).max(120),
  ssoAssignableRoleSchema,
);

const httpUrlSchema = z
  .string()
  .url()
  .max(500)
  .refine(
    (val) => val.startsWith("https://") || val.startsWith("http://"),
    "URL must use http:// or https:// protocol",
  );

export const domainNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(255)
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    "Enter a valid corporate domain name (e.g. acme-builders.com)",
  );

export const createSsoProviderSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    type: z.enum([SsoProviderType.OIDC, SsoProviderType.SAML]),
    isEnabled: z.boolean().default(true),
    enforceSso: z.boolean().default(false),
    jitProvisioning: z.boolean().default(true),
    defaultRole: ssoAssignableRoleSchema.default(Role.Member),
    groupRoleMapping: groupRoleMappingSchema.default({}),

    // OIDC fields
    oidcIssuer: httpUrlSchema.optional(),
    oidcAuthorizationEndpoint: httpUrlSchema.optional(),
    oidcTokenEndpoint: httpUrlSchema.optional(),
    oidcUserInfoEndpoint: httpUrlSchema.optional(),
    oidcJwksUri: httpUrlSchema.optional(),
    oidcClientId: z.string().trim().min(1).max(255).optional(),
    oidcClientSecret: z.string().min(1).max(1000).optional(),
    oidcScopes: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .default("openid email profile"),

    // SAML 2.0 fields
    samlEntityId: z.string().trim().min(1).max(500).optional(),
    samlSsoUrl: httpUrlSchema.optional(),
    samlCertificatePem: z.string().trim().min(32).max(16384).optional(),
    samlWantAssertionsSigned: z.boolean().default(true),
    samlNameIdFormat: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .default("urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress"),
  })
  .superRefine((data, ctx) => {
    if (data.type === SsoProviderType.OIDC) {
      if (!data.oidcIssuer) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["oidcIssuer"],
          message: "OIDC Issuer URL is required",
        });
      }
      if (!data.oidcClientId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["oidcClientId"],
          message: "OIDC Client ID is required",
        });
      }
      if (!data.oidcClientSecret) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["oidcClientSecret"],
          message: "OIDC Client Secret is required",
        });
      }
    }

    if (data.type === SsoProviderType.SAML) {
      if (!data.samlEntityId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["samlEntityId"],
          message: "SAML IdP Entity ID is required",
        });
      }
      if (!data.samlSsoUrl) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["samlSsoUrl"],
          message: "SAML SSO URL is required",
        });
      }
      if (!data.samlCertificatePem) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["samlCertificatePem"],
          message: "SAML X.509 signing certificate (PEM) is required",
        });
      }
    }
  });

export type CreateSsoProviderInput = z.infer<typeof createSsoProviderSchema>;

export const updateSsoProviderSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  isEnabled: z.boolean().optional(),
  enforceSso: z.boolean().optional(),
  jitProvisioning: z.boolean().optional(),
  defaultRole: ssoAssignableRoleSchema.optional(),
  groupRoleMapping: groupRoleMappingSchema.optional(),

  oidcIssuer: httpUrlSchema.optional(),
  oidcAuthorizationEndpoint: httpUrlSchema.optional().nullable(),
  oidcTokenEndpoint: httpUrlSchema.optional().nullable(),
  oidcUserInfoEndpoint: httpUrlSchema.optional().nullable(),
  oidcJwksUri: httpUrlSchema.optional().nullable(),
  oidcClientId: z.string().trim().min(1).max(255).optional(),
  oidcClientSecret: z.string().min(1).max(1000).optional(),
  oidcScopes: z.string().trim().min(1).max(500).optional(),

  samlEntityId: z.string().trim().min(1).max(500).optional(),
  samlSsoUrl: httpUrlSchema.optional(),
  samlCertificatePem: z.string().trim().min(32).max(16384).optional(),
  samlWantAssertionsSigned: z.boolean().optional(),
  samlNameIdFormat: z.string().trim().min(1).max(255).optional(),
});

export type UpdateSsoProviderInput = z.infer<typeof updateSsoProviderSchema>;

export const createVerifiedDomainSchema = z.object({
  domain: domainNameSchema,
});

export type CreateVerifiedDomainInput = z.infer<
  typeof createVerifiedDomainSchema
>;

export const createScimTokenSchema = z.object({
  name: z.string().trim().min(2).max(120),
  expiresInDays: z.coerce.number().int().min(1).max(730).optional(),
});

export type CreateScimTokenInput = z.infer<typeof createScimTokenSchema>;

export const ssoExchangeSchema = z.object({
  code: z.string().trim().min(16).max(256),
});

export type SsoExchangeInput = z.infer<typeof ssoExchangeSchema>;

export interface SsoServiceProviderUrls {
  callbackUrl?: string;
  spEntityId?: string;
  acsUrl?: string;
  metadataUrl?: string;
}

export interface SsoIdentityProviderDTO {
  id: string;
  tenantId: string;
  name: string;
  type: SsoProviderType;
  isEnabled: boolean;
  enforceSso: boolean;
  jitProvisioning: boolean;
  defaultRole: SsoAssignableRole;
  groupRoleMapping: Record<string, SsoAssignableRole>;

  oidcIssuer?: string | null;
  oidcAuthorizationEndpoint?: string | null;
  oidcTokenEndpoint?: string | null;
  oidcUserInfoEndpoint?: string | null;
  oidcJwksUri?: string | null;
  oidcClientId?: string | null;
  hasOidcClientSecret: boolean;
  oidcScopes: string;

  samlEntityId?: string | null;
  samlSsoUrl?: string | null;
  samlCertificateFingerprint?: string | null;
  samlWantAssertionsSigned: boolean;
  samlNameIdFormat: string;

  serviceProviderUrls: SsoServiceProviderUrls;
  createdAt: string;
  updatedAt: string;
}

export interface VerifiedDomainDTO {
  id: string;
  tenantId: string;
  domain: string;
  verificationToken: string;
  txtRecordName: string;
  txtRecordValue: string;
  status: VerifiedDomainStatus;
  verifiedAt?: string | null;
  lastCheckedAt?: string | null;
  createdAt: string;
}

export interface ScimTokenDTO {
  id: string;
  tenantId: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

export interface CreateScimTokenResponse {
  token: ScimTokenDTO;
  /** Plaintext SCIM bearer token returned once at creation. */
  plaintextToken: string;
}

export interface SsoDiscoveryProviderDTO {
  id: string;
  name: string;
  type: SsoProviderType;
  loginPath: string;
}

export interface SsoDiscoveryResponse {
  found: boolean;
  enforceSso: boolean;
  tenantSlug?: string;
  tenantName?: string;
  provider?: SsoDiscoveryProviderDTO;
}

export interface ScimEmail {
  value: string;
  type?: string;
  primary?: boolean;
}

export interface ScimName {
  formatted?: string;
  givenName?: string;
  familyName?: string;
}

export interface ScimUserResource {
  schemas: string[];
  id: string;
  externalId?: string;
  userName: string;
  name?: ScimName;
  displayName?: string;
  emails?: ScimEmail[];
  active: boolean;
  roles?: Array<{ value: string; display?: string; primary?: boolean }>;
  meta?: {
    resourceType: "User";
    created?: string;
    lastModified?: string;
    location?: string;
  };
}

export interface ScimGroupMember {
  value: string;
  display?: string;
  $ref?: string;
}

export interface ScimGroupResource {
  schemas: string[];
  id: string;
  displayName: string;
  members: ScimGroupMember[];
  meta?: {
    resourceType: "Group";
    location?: string;
  };
}

export interface ScimListResponse<T> {
  schemas: string[];
  totalResults: number;
  startIndex: number;
  itemsPerPage: number;
  Resources: T[];
}

export interface ScimErrorResponse {
  schemas: string[];
  status: string;
  scimType?: string;
  detail: string;
}
