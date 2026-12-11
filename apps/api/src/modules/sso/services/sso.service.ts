import crypto from "node:crypto";
import { promises as dnsPromises } from "node:dns";
import {
  appendTamperEvidentAuditLog,
  decryptField,
  encryptField,
  prisma,
  runInTransaction,
  tenantContext,
  withSystemRlsBypass,
  type SsoIdentityProvider,
  type VerifiedDomain,
} from "@pillar/database";
import { authConfig, serverConfig } from "@pillar/config";
import {
  getRoleRank,
  Role,
  SSO_ASSIGNABLE_ROLES,
  SsoProviderType,
  VerifiedDomainStatus,
  type CreateSsoProviderInput,
  type SsoAssignableRole,
  type SsoDiscoveryResponse,
  type SsoIdentityProviderDTO,
  type UpdateSsoProviderInput,
  type VerifiedDomainDTO,
} from "@pillar/shared";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";
import { issueRefreshToken } from "@/common/utils/token.util.js";
import { invalidateUserProfileCache } from "@/common/services/auth-cache.service.js";
import { invalidateMembershipCache } from "@/plugins/tenant.plugin.js";
import { assertTenantSeatLimit } from "@/modules/invitations/services/invitation.service.js";
import {
  assertSafeExternalUrl,
  discoverOidcMetadata,
  fetchJwks,
  generateOpaqueToken,
  generatePkcePair,
  verifyOidcIdToken,
} from "../domain/oidc.crypto.js";
import {
  buildSamlAuthnRequestUrl,
  buildSamlSpMetadataXml,
  getCertificateFingerprint,
  normalizeCertificatePem,
  verifySamlResponse,
} from "../domain/saml.crypto.js";

export type TxtResolver = (hostname: string) => Promise<string[][]>;

const defaultTxtResolver: TxtResolver = (hostname) =>
  dnsPromises.resolveTxt(hostname);

const OIDC_STATE_TTL_SECONDS = 600;
const SAML_RELAY_TTL_SECONDS = 600;
const SAML_REPLAY_TTL_SECONDS = 3600;
const SSO_EXCHANGE_TTL_SECONDS = 120;

export class SsoError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function resolvePublicApiOrigin(requestHeaders?: {
  protocol?: string;
  host?: string;
  forwardedProto?: string;
  forwardedHost?: string;
}): string {
  const host = requestHeaders?.forwardedHost || requestHeaders?.host;
  if (host && host !== "localhost:80") {
    const proto =
      requestHeaders?.forwardedProto || requestHeaders?.protocol || "https";
    return `${proto}://${host}`.replace(/\/+$/, "");
  }
  return serverConfig.frontendUrl.replace(/\/+$/, "");
}

function buildSpEntityId(providerId: string): string {
  return `${serverConfig.frontendUrl.replace(/\/+$/, "")}/api/v1/sso/saml/${providerId}/metadata.xml`;
}

function buildServiceProviderUrls(
  provider: { id: string; type: string },
  apiOrigin: string,
) {
  const base = apiOrigin.replace(/\/+$/, "");
  if (provider.type === SsoProviderType.OIDC) {
    return {
      callbackUrl: `${base}/api/v1/sso/oidc/${provider.id}/callback`,
    };
  }
  return {
    spEntityId: buildSpEntityId(provider.id),
    acsUrl: `${base}/api/v1/sso/saml/${provider.id}/acs`,
    metadataUrl: `${base}/api/v1/sso/saml/${provider.id}/metadata.xml`,
  };
}

function normalizeGroupMapping(
  raw: unknown,
): Record<string, SsoAssignableRole> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const assignable = new Set<string>(SSO_ASSIGNABLE_ROLES);
  const result = new Map<string, SsoAssignableRole>();
  for (const [group, role] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof role === "string" && assignable.has(role)) {
      result.set(group, role as SsoAssignableRole);
    }
  }
  return Object.fromEntries(result);
}

function sanitizeRole(role: string | undefined | null): SsoAssignableRole {
  if (role && (SSO_ASSIGNABLE_ROLES as readonly string[]).includes(role)) {
    return role as SsoAssignableRole;
  }
  return Role.Member;
}

export function resolveMappedRole(
  groups: string[],
  mappingRaw: unknown,
  defaultRoleRaw: string,
): SsoAssignableRole {
  const mapping = new Map(Object.entries(normalizeGroupMapping(mappingRaw)));
  const fallback = sanitizeRole(defaultRoleRaw);
  let bestRole: SsoAssignableRole | undefined;

  for (const group of groups) {
    const matched = mapping.get(group);
    if (!matched) continue;
    if (!bestRole || getRoleRank(matched) > getRoleRank(bestRole)) {
      bestRole = matched;
    }
  }

  return bestRole ?? fallback;
}

function toProviderDto(
  provider: SsoIdentityProvider,
  apiOrigin: string,
): SsoIdentityProviderDTO {
  let certFingerprint: string | null = null;
  if (provider.samlCertificatePem) {
    try {
      certFingerprint = getCertificateFingerprint(provider.samlCertificatePem);
    } catch {
      certFingerprint = null;
    }
  }

  return {
    id: provider.id,
    tenantId: provider.tenantId,
    name: provider.name,
    type: provider.type as SsoProviderType,
    isEnabled: provider.isEnabled,
    enforceSso: provider.enforceSso,
    jitProvisioning: provider.jitProvisioning,
    defaultRole: sanitizeRole(provider.defaultRole),
    groupRoleMapping: normalizeGroupMapping(provider.groupRoleMapping),
    oidcIssuer: provider.oidcIssuer,
    oidcAuthorizationEndpoint: provider.oidcAuthorizationEndpoint,
    oidcTokenEndpoint: provider.oidcTokenEndpoint,
    oidcUserInfoEndpoint: provider.oidcUserInfoEndpoint,
    oidcJwksUri: provider.oidcJwksUri,
    oidcClientId: provider.oidcClientId,
    hasOidcClientSecret: Boolean(provider.oidcClientSecretEncrypted),
    oidcScopes: provider.oidcScopes,
    samlEntityId: provider.samlEntityId,
    samlSsoUrl: provider.samlSsoUrl,
    samlCertificateFingerprint: certFingerprint,
    samlWantAssertionsSigned: provider.samlWantAssertionsSigned,
    samlNameIdFormat: provider.samlNameIdFormat,
    serviceProviderUrls: buildServiceProviderUrls(provider, apiOrigin),
    createdAt: provider.createdAt.toISOString(),
    updatedAt: provider.updatedAt.toISOString(),
  };
}

function toDomainDto(domain: VerifiedDomain): VerifiedDomainDTO {
  return {
    id: domain.id,
    tenantId: domain.tenantId,
    domain: domain.domain,
    verificationToken: domain.verificationToken,
    txtRecordName: `_pillar-verification.${domain.domain}`,
    txtRecordValue: domain.verificationToken,
    status: domain.status as VerifiedDomainStatus,
    verifiedAt: domain.verifiedAt ? domain.verifiedAt.toISOString() : null,
    lastCheckedAt: domain.lastCheckedAt
      ? domain.lastCheckedAt.toISOString()
      : null,
    createdAt: domain.createdAt.toISOString(),
  };
}

async function recordSsoAudit(params: {
  tenantId: string;
  userId?: string | null;
  action: string;
  model: string;
  recordId: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    if (typeof prisma.systemAuditLog?.create !== "function") return;
    await tenantContext.run(
      { tenantId: params.tenantId, userId: params.userId ?? undefined },
      () =>
        runInTransaction((tx) =>
          appendTamperEvidentAuditLog(tx, {
            tenantId: params.tenantId,
            userId: params.userId ?? null,
            action: params.action,
            model: params.model,
            recordId: params.recordId,
            newData: params.details ?? {},
          }),
        ),
    );
  } catch (err) {
    logger.warn({ err, params }, "Failed to record SSO audit log");
  }
}

// ============================================================================
// Admin Management (IdP + Verified Domains)
// ============================================================================

export async function listSsoProviders(
  tenantId: string,
  apiOrigin: string,
): Promise<SsoIdentityProviderDTO[]> {
  const providers = await prisma.ssoIdentityProvider.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
  });
  return providers.map((p) => toProviderDto(p, apiOrigin));
}

export async function createSsoProvider(params: {
  tenantId: string;
  userId: string;
  input: CreateSsoProviderInput;
  apiOrigin: string;
}): Promise<SsoIdentityProviderDTO> {
  const { tenantId, userId, input, apiOrigin } = params;

  if (input.oidcIssuer) assertSafeExternalUrl(input.oidcIssuer);
  if (input.oidcAuthorizationEndpoint) {
    assertSafeExternalUrl(input.oidcAuthorizationEndpoint);
  }
  if (input.oidcTokenEndpoint) assertSafeExternalUrl(input.oidcTokenEndpoint);
  if (input.oidcJwksUri) assertSafeExternalUrl(input.oidcJwksUri);
  if (input.samlSsoUrl) assertSafeExternalUrl(input.samlSsoUrl);

  let normalizedPem: string | undefined;
  if (input.samlCertificatePem) {
    try {
      normalizedPem = normalizeCertificatePem(input.samlCertificatePem);
      new crypto.X509Certificate(normalizedPem);
    } catch {
      throw new SsoError(
        "INVALID_SAML_CERTIFICATE",
        "Provided SAML signing certificate is not a valid X.509 PEM certificate",
        400,
      );
    }
  }

  const created = await prisma.ssoIdentityProvider.create({
    data: {
      tenantId,
      name: input.name,
      type: input.type,
      isEnabled: input.isEnabled,
      enforceSso: input.enforceSso,
      jitProvisioning: input.jitProvisioning,
      defaultRole: sanitizeRole(input.defaultRole),
      groupRoleMapping: normalizeGroupMapping(input.groupRoleMapping),
      oidcIssuer: input.oidcIssuer,
      oidcAuthorizationEndpoint: input.oidcAuthorizationEndpoint,
      oidcTokenEndpoint: input.oidcTokenEndpoint,
      oidcUserInfoEndpoint: input.oidcUserInfoEndpoint,
      oidcJwksUri: input.oidcJwksUri,
      oidcClientId: input.oidcClientId,
      oidcClientSecretEncrypted: input.oidcClientSecret
        ? encryptField(input.oidcClientSecret)
        : undefined,
      oidcScopes: input.oidcScopes,
      samlEntityId: input.samlEntityId,
      samlSsoUrl: input.samlSsoUrl,
      samlCertificatePem: normalizedPem,
      samlWantAssertionsSigned: input.samlWantAssertionsSigned,
      samlNameIdFormat: input.samlNameIdFormat,
    },
  });

  await recordSsoAudit({
    tenantId,
    userId,
    action: "SSO_PROVIDER_CREATED",
    model: "SsoIdentityProvider",
    recordId: created.id,
    details: { name: created.name, type: created.type },
  });

  return toProviderDto(created, apiOrigin);
}

export async function updateSsoProvider(params: {
  tenantId: string;
  userId: string;
  providerId: string;
  input: UpdateSsoProviderInput;
  apiOrigin: string;
}): Promise<SsoIdentityProviderDTO> {
  const { tenantId, userId, providerId, input, apiOrigin } = params;
  const existing = await prisma.ssoIdentityProvider.findFirst({
    where: { id: providerId, tenantId },
  });

  if (!existing) {
    throw new SsoError("NOT_FOUND", "SSO identity provider not found", 404);
  }

  if (input.oidcIssuer) assertSafeExternalUrl(input.oidcIssuer);
  if (input.oidcAuthorizationEndpoint) {
    assertSafeExternalUrl(input.oidcAuthorizationEndpoint);
  }
  if (input.oidcTokenEndpoint) assertSafeExternalUrl(input.oidcTokenEndpoint);
  if (input.oidcJwksUri) assertSafeExternalUrl(input.oidcJwksUri);
  if (input.samlSsoUrl) assertSafeExternalUrl(input.samlSsoUrl);

  let normalizedPem: string | undefined;
  if (input.samlCertificatePem) {
    try {
      normalizedPem = normalizeCertificatePem(input.samlCertificatePem);
      new crypto.X509Certificate(normalizedPem);
    } catch {
      throw new SsoError(
        "INVALID_SAML_CERTIFICATE",
        "Provided SAML signing certificate is not a valid X.509 PEM certificate",
        400,
      );
    }
  }

  const updated = await prisma.ssoIdentityProvider.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
      ...(input.enforceSso !== undefined
        ? { enforceSso: input.enforceSso }
        : {}),
      ...(input.jitProvisioning !== undefined
        ? { jitProvisioning: input.jitProvisioning }
        : {}),
      ...(input.defaultRole !== undefined
        ? { defaultRole: sanitizeRole(input.defaultRole) }
        : {}),
      ...(input.groupRoleMapping !== undefined
        ? { groupRoleMapping: normalizeGroupMapping(input.groupRoleMapping) }
        : {}),
      ...(input.oidcIssuer !== undefined
        ? { oidcIssuer: input.oidcIssuer }
        : {}),
      ...(input.oidcAuthorizationEndpoint !== undefined
        ? { oidcAuthorizationEndpoint: input.oidcAuthorizationEndpoint }
        : {}),
      ...(input.oidcTokenEndpoint !== undefined
        ? { oidcTokenEndpoint: input.oidcTokenEndpoint }
        : {}),
      ...(input.oidcUserInfoEndpoint !== undefined
        ? { oidcUserInfoEndpoint: input.oidcUserInfoEndpoint }
        : {}),
      ...(input.oidcJwksUri !== undefined
        ? { oidcJwksUri: input.oidcJwksUri }
        : {}),
      ...(input.oidcClientId !== undefined
        ? { oidcClientId: input.oidcClientId }
        : {}),
      ...(input.oidcClientSecret !== undefined
        ? { oidcClientSecretEncrypted: encryptField(input.oidcClientSecret) }
        : {}),
      ...(input.oidcScopes !== undefined
        ? { oidcScopes: input.oidcScopes }
        : {}),
      ...(input.samlEntityId !== undefined
        ? { samlEntityId: input.samlEntityId }
        : {}),
      ...(input.samlSsoUrl !== undefined
        ? { samlSsoUrl: input.samlSsoUrl }
        : {}),
      ...(normalizedPem !== undefined
        ? { samlCertificatePem: normalizedPem }
        : {}),
      ...(input.samlWantAssertionsSigned !== undefined
        ? { samlWantAssertionsSigned: input.samlWantAssertionsSigned }
        : {}),
      ...(input.samlNameIdFormat !== undefined
        ? { samlNameIdFormat: input.samlNameIdFormat }
        : {}),
    },
  });

  await recordSsoAudit({
    tenantId,
    userId,
    action: "SSO_PROVIDER_UPDATED",
    model: "SsoIdentityProvider",
    recordId: updated.id,
    details: { name: updated.name, isEnabled: updated.isEnabled },
  });

  return toProviderDto(updated, apiOrigin);
}

export async function deleteSsoProvider(params: {
  tenantId: string;
  userId: string;
  providerId: string;
}): Promise<void> {
  const existing = await prisma.ssoIdentityProvider.findFirst({
    where: { id: params.providerId, tenantId: params.tenantId },
  });
  if (!existing) {
    throw new SsoError("NOT_FOUND", "SSO identity provider not found", 404);
  }
  await prisma.ssoIdentityProvider.delete({ where: { id: existing.id } });
  await recordSsoAudit({
    tenantId: params.tenantId,
    userId: params.userId,
    action: "SSO_PROVIDER_DELETED",
    model: "SsoIdentityProvider",
    recordId: existing.id,
    details: { name: existing.name },
  });
}

export async function listVerifiedDomains(
  tenantId: string,
): Promise<VerifiedDomainDTO[]> {
  const domains = await prisma.verifiedDomain.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
  });
  return domains.map(toDomainDto);
}

export async function createVerifiedDomain(params: {
  tenantId: string;
  userId: string;
  domain: string;
}): Promise<VerifiedDomainDTO> {
  const normalizedDomain = params.domain.trim().toLowerCase();

  // Check globally across tenants under RLS bypass to avoid leaking whether another tenant owns it vs conflict
  const existingGlobal = await withSystemRlsBypass(() =>
    prisma.verifiedDomain.findUnique({ where: { domain: normalizedDomain } }),
  );
  if (existingGlobal) {
    throw new SsoError(
      "DOMAIN_ALREADY_REGISTERED",
      `Domain ${normalizedDomain} is already registered`,
      409,
    );
  }

  const verificationToken = `pillar-verification=${crypto.randomBytes(16).toString("hex")}`;
  const created = await prisma.verifiedDomain.create({
    data: {
      tenantId: params.tenantId,
      domain: normalizedDomain,
      verificationToken,
      status: VerifiedDomainStatus.PENDING,
    },
  });

  await recordSsoAudit({
    tenantId: params.tenantId,
    userId: params.userId,
    action: "SSO_DOMAIN_ADDED",
    model: "VerifiedDomain",
    recordId: created.id,
    details: { domain: created.domain },
  });

  return toDomainDto(created);
}

export async function verifyDomainDns(params: {
  tenantId: string;
  userId: string;
  domainId: string;
  resolveTxt?: TxtResolver;
}): Promise<VerifiedDomainDTO> {
  const domainRecord = await prisma.verifiedDomain.findFirst({
    where: { id: params.domainId, tenantId: params.tenantId },
  });
  if (!domainRecord) {
    throw new SsoError("NOT_FOUND", "Domain registration not found", 404);
  }

  const resolver = params.resolveTxt ?? defaultTxtResolver;
  const candidateHosts = [
    `_pillar-verification.${domainRecord.domain}`,
    domainRecord.domain,
  ];

  let matched = false;
  for (const host of candidateHosts) {
    try {
      const records = await resolver(host);
      const flattened = records.map((chunks) => chunks.join("").trim());
      if (flattened.includes(domainRecord.verificationToken)) {
        matched = true;
        break;
      }
    } catch {
      // NXDOMAIN / ENODATA on one host continues to next candidate
    }
  }

  if (!matched) {
    await prisma.verifiedDomain.update({
      where: { id: domainRecord.id },
      data: { lastCheckedAt: new Date() },
    });
    throw new SsoError(
      "DNS_VERIFICATION_FAILED",
      `TXT record "${domainRecord.verificationToken}" not found at _pillar-verification.${domainRecord.domain} or ${domainRecord.domain}`,
      400,
    );
  }

  const updated = await prisma.verifiedDomain.update({
    where: { id: domainRecord.id },
    data: {
      status: VerifiedDomainStatus.VERIFIED,
      verifiedAt: domainRecord.verifiedAt ?? new Date(),
      lastCheckedAt: new Date(),
    },
  });

  await recordSsoAudit({
    tenantId: params.tenantId,
    userId: params.userId,
    action: "SSO_DOMAIN_VERIFIED",
    model: "VerifiedDomain",
    recordId: updated.id,
    details: { domain: updated.domain },
  });

  return toDomainDto(updated);
}

export async function deleteVerifiedDomain(params: {
  tenantId: string;
  userId: string;
  domainId: string;
}): Promise<void> {
  const existing = await prisma.verifiedDomain.findFirst({
    where: { id: params.domainId, tenantId: params.tenantId },
  });
  if (!existing) {
    throw new SsoError("NOT_FOUND", "Verified domain not found", 404);
  }
  await prisma.verifiedDomain.delete({ where: { id: existing.id } });
  await recordSsoAudit({
    tenantId: params.tenantId,
    userId: params.userId,
    action: "SSO_DOMAIN_DELETED",
    model: "VerifiedDomain",
    recordId: existing.id,
    details: { domain: existing.domain },
  });
}

// ============================================================================
// Public SSO Discovery
// ============================================================================

export async function discoverSsoProvider(params: {
  email?: string;
  slug?: string;
}): Promise<SsoDiscoveryResponse> {
  return withSystemRlsBypass(async () => {
    let tenant: { id: string; slug: string; name: string } | null = null;

    if (params.email) {
      const emailDomain = params.email.trim().toLowerCase().split("@")[1];
      if (!emailDomain) {
        return { found: false, enforceSso: false };
      }
      const verifiedDomain = await prisma.verifiedDomain.findFirst({
        where: {
          domain: emailDomain,
          status: VerifiedDomainStatus.VERIFIED,
        },
        include: {
          tenant: { select: { id: true, slug: true, name: true } },
        },
      });
      tenant = verifiedDomain?.tenant ?? null;
    } else if (params.slug) {
      tenant = await prisma.tenant.findUnique({
        where: { slug: params.slug.trim().toLowerCase() },
        select: { id: true, slug: true, name: true },
      });
    }

    if (!tenant) {
      return { found: false, enforceSso: false };
    }

    const provider = await prisma.ssoIdentityProvider.findFirst({
      where: {
        tenantId: tenant.id,
        isEnabled: true,
      },
      orderBy: { createdAt: "asc" },
    });

    if (!provider) {
      return { found: false, enforceSso: false };
    }

    const loginPath =
      provider.type === SsoProviderType.OIDC
        ? `/api/v1/sso/oidc/${provider.id}/login`
        : `/api/v1/sso/saml/${provider.id}/login`;

    return {
      found: true,
      enforceSso: provider.enforceSso,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
      provider: {
        id: provider.id,
        name: provider.name,
        type: provider.type as SsoProviderType,
        loginPath,
      },
    };
  });
}

// ============================================================================
// JIT Provisioning & Exchange Session Binding
// ============================================================================

async function provisionAndBindSsoUser(params: {
  provider: SsoIdentityProvider;
  subject: string;
  email: string;
  displayName?: string;
  givenName?: string;
  familyName?: string;
  groups: string[];
}): Promise<{ exchangeCode: string; userId: string; tenantId: string }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const emailDomain = normalizedEmail.split("@")[1];

  if (!emailDomain) {
    throw new SsoError(
      "INVALID_EMAIL",
      "Identity provider returned invalid email",
      400,
    );
  }

  // Enforce verified corporate domain ownership on tenant
  const verifiedDomain = await withSystemRlsBypass(() =>
    prisma.verifiedDomain.findFirst({
      where: {
        tenantId: params.provider.tenantId,
        domain: emailDomain,
        status: VerifiedDomainStatus.VERIFIED,
      },
    }),
  );

  if (!verifiedDomain) {
    throw new SsoError(
      "UNVERIFIED_EMAIL_DOMAIN",
      `Domain "${emailDomain}" is not verified for this organization`,
      403,
    );
  }

  const mappedRole = resolveMappedRole(
    params.groups,
    params.provider.groupRoleMapping,
    params.provider.defaultRole,
  );
  const resolvedName =
    params.displayName?.trim() ||
    [params.givenName, params.familyName].filter(Boolean).join(" ").trim() ||
    normalizedEmail.split("@")[0] ||
    "Enterprise User";

  const user = await withSystemRlsBypass(async () => {
    const existingIdentity = await prisma.externalUserIdentity.findUnique({
      where: {
        tenantId_providerType_subject: {
          tenantId: params.provider.tenantId,
          providerType: params.provider.type,
          subject: params.subject,
        },
      },
      include: { user: true },
    });

    const existingUserByEmail =
      existingIdentity?.user ??
      (await prisma.user.findUnique({ where: { email: normalizedEmail } }));

    if (existingUserByEmail && existingUserByEmail.isActive === false) {
      throw new SsoError(
        "ACCOUNT_DEACTIVATED",
        "User account is deactivated",
        403,
      );
    }

    return tenantContext.run({ tenantId: params.provider.tenantId }, () =>
      runInTransaction(async (tx) => {
        let targetUser = existingUserByEmail;

        if (!targetUser) {
          if (!params.provider.jitProvisioning) {
            throw new SsoError(
              "JIT_DISABLED",
              "User does not exist and Just-in-Time provisioning is disabled",
              403,
            );
          }
          await assertTenantSeatLimit(params.provider.tenantId, tx);
          targetUser = await tx.user.create({
            data: {
              email: normalizedEmail,
              name: resolvedName,
              passwordHash: null,
              isActive: true,
            },
          });
        }

        const membership = await tx.tenantMembership.findUnique({
          where: {
            tenantId_userId: {
              tenantId: params.provider.tenantId,
              userId: targetUser.id,
            },
          },
        });

        if (!membership) {
          if (!params.provider.jitProvisioning) {
            throw new SsoError(
              "JIT_DISABLED",
              "User lacks workspace membership and Just-in-Time provisioning is disabled",
              403,
            );
          }
          await assertTenantSeatLimit(params.provider.tenantId, tx);
          await tx.tenantMembership.create({
            data: {
              tenantId: params.provider.tenantId,
              userId: targetUser.id,
              role: mappedRole,
            },
          });
        } else if (
          membership.role !== Role.Owner &&
          membership.role !== mappedRole &&
          params.groups.length > 0
        ) {
          await tx.tenantMembership.update({
            where: { id: membership.id },
            data: { role: mappedRole },
          });
        }

        await tx.externalUserIdentity.upsert({
          where: {
            tenantId_providerType_subject: {
              tenantId: params.provider.tenantId,
              providerType: params.provider.type,
              subject: params.subject,
            },
          },
          create: {
            tenantId: params.provider.tenantId,
            userId: targetUser.id,
            providerId: params.provider.id,
            providerType: params.provider.type,
            subject: params.subject,
            email: normalizedEmail,
            lastSyncedAt: new Date(),
          },
          update: {
            userId: targetUser.id,
            providerId: params.provider.id,
            email: normalizedEmail,
            lastSyncedAt: new Date(),
          },
        });

        await appendTamperEvidentAuditLog(tx, {
          tenantId: params.provider.tenantId,
          userId: targetUser.id,
          action: "SSO_USER_LOGIN",
          model: "User",
          recordId: targetUser.id,
          newData: {
            providerId: params.provider.id,
            providerType: params.provider.type,
            email: normalizedEmail,
            role: membership?.role === Role.Owner ? Role.Owner : mappedRole,
          },
        });

        return targetUser;
      }),
    );
  });

  await Promise.all([
    invalidateMembershipCache(user.id, params.provider.tenantId),
    invalidateUserProfileCache(user.id),
  ]);

  const exchangeCode = generateOpaqueToken(32);
  await redis.set(
    `sso:exchange:${exchangeCode}`,
    JSON.stringify({
      userId: user.id,
      tenantId: params.provider.tenantId,
      providerId: params.provider.id,
      providerType: params.provider.type,
    }),
    "EX",
    SSO_EXCHANGE_TTL_SECONDS,
  );

  return {
    exchangeCode,
    userId: user.id,
    tenantId: params.provider.tenantId,
  };
}

// ============================================================================
// OIDC Execution Flow
// ============================================================================

export async function initiateOidcLogin(params: {
  providerId: string;
  apiOrigin: string;
  fetcher?: typeof fetch;
}): Promise<string> {
  const provider = await withSystemRlsBypass(() =>
    prisma.ssoIdentityProvider.findUnique({ where: { id: params.providerId } }),
  );

  if (
    !provider ||
    !provider.isEnabled ||
    provider.type !== SsoProviderType.OIDC
  ) {
    throw new SsoError(
      "SSO_PROVIDER_NOT_FOUND",
      "Enabled OIDC provider not found",
      404,
    );
  }

  if (!provider.oidcIssuer || !provider.oidcClientId) {
    throw new SsoError(
      "SSO_MISCONFIGURED",
      "OIDC provider is missing issuer or client ID",
      400,
    );
  }

  let authorizationEndpoint = provider.oidcAuthorizationEndpoint ?? undefined;
  let tokenEndpoint = provider.oidcTokenEndpoint ?? undefined;
  let jwksUri = provider.oidcJwksUri ?? undefined;
  let issuer = provider.oidcIssuer;

  if (!authorizationEndpoint || !tokenEndpoint || !jwksUri) {
    const discovered = await discoverOidcMetadata(
      provider.oidcIssuer,
      params.fetcher,
    );
    authorizationEndpoint =
      authorizationEndpoint ?? discovered.authorization_endpoint;
    tokenEndpoint = tokenEndpoint ?? discovered.token_endpoint;
    jwksUri = jwksUri ?? discovered.jwks_uri;
    issuer = discovered.issuer;
  }

  assertSafeExternalUrl(authorizationEndpoint);
  assertSafeExternalUrl(tokenEndpoint);
  assertSafeExternalUrl(jwksUri);

  const state = generateOpaqueToken(32);
  const nonce = generateOpaqueToken(32);
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const redirectUri = `${params.apiOrigin.replace(/\/+$/, "")}/api/v1/sso/oidc/${provider.id}/callback`;

  await redis.set(
    `sso:oidc:state:${state}`,
    JSON.stringify({
      providerId: provider.id,
      tenantId: provider.tenantId,
      nonce,
      codeVerifier,
      redirectUri,
      tokenEndpoint,
      jwksUri,
      issuer,
    }),
    "EX",
    OIDC_STATE_TTL_SECONDS,
  );

  const authUrl = new URL(authorizationEndpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", provider.oidcClientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set(
    "scope",
    provider.oidcScopes || "openid email profile",
  );
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("nonce", nonce);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");

  return authUrl.toString();
}

export async function handleOidcCallback(params: {
  providerId: string;
  code: string;
  state: string;
  fetcher?: typeof fetch;
}): Promise<{ redirectUrl: string; exchangeCode: string }> {
  const stateKey = `sso:oidc:state:${params.state}`;
  const rawState = await redis.get(stateKey);
  if (rawState) {
    await redis.del(stateKey);
  }
  if (!rawState) {
    throw new SsoError(
      "SSO_INVALID_STATE",
      "Invalid or expired OIDC state parameter",
      400,
    );
  }

  const stateData = JSON.parse(rawState) as {
    providerId: string;
    tenantId: string;
    nonce: string;
    codeVerifier: string;
    redirectUri: string;
    tokenEndpoint: string;
    jwksUri: string;
    issuer: string;
  };

  if (stateData.providerId !== params.providerId) {
    throw new SsoError(
      "SSO_INVALID_STATE",
      "OIDC state provider mismatch",
      400,
    );
  }

  const provider = await withSystemRlsBypass(() =>
    prisma.ssoIdentityProvider.findUnique({ where: { id: params.providerId } }),
  );
  if (
    !provider ||
    !provider.isEnabled ||
    provider.type !== SsoProviderType.OIDC ||
    !provider.oidcClientId ||
    !provider.oidcClientSecretEncrypted
  ) {
    throw new SsoError(
      "SSO_PROVIDER_NOT_FOUND",
      "Enabled OIDC provider not found",
      404,
    );
  }

  const clientSecret = decryptField(provider.oidcClientSecretEncrypted);
  const fetcher = params.fetcher ?? fetch;
  assertSafeExternalUrl(stateData.tokenEndpoint);

  const formBody = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: stateData.redirectUri,
    client_id: provider.oidcClientId,
    client_secret: clientSecret,
    code_verifier: stateData.codeVerifier,
  });

  const tokenRes = await fetcher(stateData.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: formBody.toString(),
    signal: AbortSignal.timeout(8000),
  });

  if (!tokenRes.ok) {
    throw new SsoError(
      "OIDC_TOKEN_EXCHANGE_FAILED",
      `OIDC token exchange failed (${tokenRes.status})`,
      401,
    );
  }

  const tokenJson = (await tokenRes.json()) as { id_token?: string };
  if (!tokenJson.id_token) {
    throw new SsoError(
      "OIDC_MISSING_ID_TOKEN",
      "OIDC token response omitted id_token",
      401,
    );
  }

  const jwks = await fetchJwks(stateData.jwksUri, fetcher);
  const claims = verifyOidcIdToken({
    idToken: tokenJson.id_token,
    expectedIssuer: stateData.issuer,
    expectedAudience: provider.oidcClientId,
    expectedNonce: stateData.nonce,
    jwks,
  });

  const { exchangeCode } = await provisionAndBindSsoUser({
    provider,
    subject: claims.sub,
    email: claims.email,
    displayName: claims.name,
    givenName: claims.givenName,
    familyName: claims.familyName,
    groups: claims.groups,
  });

  return {
    exchangeCode,
    redirectUrl: `${serverConfig.frontendUrl.replace(/\/+$/, "")}/sso/callback?code=${encodeURIComponent(exchangeCode)}`,
  };
}

// ============================================================================
// SAML 2.0 Execution Flow
// ============================================================================

export async function getSamlSpMetadata(params: {
  providerId: string;
  apiOrigin: string;
}): Promise<string> {
  const provider = await withSystemRlsBypass(() =>
    prisma.ssoIdentityProvider.findUnique({ where: { id: params.providerId } }),
  );
  if (!provider || provider.type !== SsoProviderType.SAML) {
    throw new SsoError(
      "SSO_PROVIDER_NOT_FOUND",
      "SAML provider not found",
      404,
    );
  }
  const urls = buildServiceProviderUrls(provider, params.apiOrigin);
  return buildSamlSpMetadataXml({
    entityId: urls.spEntityId ?? buildSpEntityId(provider.id),
    acsUrl:
      urls.acsUrl ??
      `${params.apiOrigin.replace(/\/+$/, "")}/api/v1/sso/saml/${provider.id}/acs`,
    nameIdFormat: provider.samlNameIdFormat,
  });
}

export async function initiateSamlLogin(params: {
  providerId: string;
  apiOrigin: string;
}): Promise<{ redirectUrl: string; relayState: string; requestId: string }> {
  const provider = await withSystemRlsBypass(() =>
    prisma.ssoIdentityProvider.findUnique({ where: { id: params.providerId } }),
  );

  if (
    !provider ||
    !provider.isEnabled ||
    provider.type !== SsoProviderType.SAML
  ) {
    throw new SsoError(
      "SSO_PROVIDER_NOT_FOUND",
      "Enabled SAML provider not found",
      404,
    );
  }
  if (
    !provider.samlSsoUrl ||
    !provider.samlEntityId ||
    !provider.samlCertificatePem
  ) {
    throw new SsoError(
      "SSO_MISCONFIGURED",
      "SAML provider configuration is incomplete",
      400,
    );
  }

  assertSafeExternalUrl(provider.samlSsoUrl);

  const relayState = generateOpaqueToken(24);
  const requestId = `_${crypto.randomBytes(16).toString("hex")}`;
  const urls = buildServiceProviderUrls(provider, params.apiOrigin);

  await redis.set(
    `sso:saml:relay:${relayState}`,
    JSON.stringify({
      providerId: provider.id,
      tenantId: provider.tenantId,
      requestId,
    }),
    "EX",
    SAML_RELAY_TTL_SECONDS,
  );

  const redirectUrl = buildSamlAuthnRequestUrl({
    ssoUrl: provider.samlSsoUrl,
    spEntityId: urls.spEntityId ?? buildSpEntityId(provider.id),
    acsUrl:
      urls.acsUrl ??
      `${params.apiOrigin.replace(/\/+$/, "")}/api/v1/sso/saml/${provider.id}/acs`,
    requestId,
    relayState,
    nameIdFormat: provider.samlNameIdFormat,
  });

  return { redirectUrl, relayState, requestId };
}

export async function handleSamlAcs(params: {
  providerId: string;
  samlResponse: string;
  relayState?: string;
}): Promise<{ redirectUrl: string; exchangeCode: string }> {
  if (params.relayState) {
    const relayKey = `sso:saml:relay:${params.relayState}`;
    const rawRelay = await redis.get(relayKey);
    if (rawRelay) {
      await redis.del(relayKey);
    }
    if (!rawRelay) {
      throw new SsoError(
        "SSO_INVALID_STATE",
        "Invalid or expired SAML RelayState",
        400,
      );
    }
    const relay = JSON.parse(rawRelay) as { providerId: string };
    if (relay.providerId !== params.providerId) {
      throw new SsoError(
        "SSO_INVALID_STATE",
        "SAML RelayState provider mismatch",
        400,
      );
    }
  }

  const provider = await withSystemRlsBypass(() =>
    prisma.ssoIdentityProvider.findUnique({ where: { id: params.providerId } }),
  );
  if (
    !provider ||
    !provider.isEnabled ||
    provider.type !== SsoProviderType.SAML ||
    !provider.samlEntityId ||
    !provider.samlCertificatePem
  ) {
    throw new SsoError(
      "SSO_PROVIDER_NOT_FOUND",
      "Enabled SAML provider not found",
      404,
    );
  }

  let assertion;
  try {
    assertion = verifySamlResponse({
      samlResponseBase64: params.samlResponse,
      idpCertificatePem: provider.samlCertificatePem,
      expectedIdpEntityId: provider.samlEntityId,
      expectedSpEntityId: buildSpEntityId(provider.id),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid SAML Response";
    throw new SsoError("SAML_VERIFICATION_FAILED", message, 401);
  }

  // Enforce single-use AssertionID replay protection
  const replayKeyHash = crypto
    .createHash("sha256")
    .update(`${provider.id}:${assertion.assertionId}`)
    .digest("hex");
  const setOk = await redis.set(
    `sso:saml:assertion:${replayKeyHash}`,
    "1",
    "EX",
    SAML_REPLAY_TTL_SECONDS,
    "NX",
  );
  if (!setOk) {
    throw new SsoError(
      "SAML_REPLAY_DETECTED",
      "SAML Assertion ID has already been consumed",
      401,
    );
  }

  const { exchangeCode } = await provisionAndBindSsoUser({
    provider,
    subject: assertion.nameId,
    email: assertion.email,
    displayName: assertion.displayName,
    givenName: assertion.firstName,
    familyName: assertion.lastName,
    groups: assertion.groups,
  });

  return {
    exchangeCode,
    redirectUrl: `${serverConfig.frontendUrl.replace(/\/+$/, "")}/sso/callback?code=${encodeURIComponent(exchangeCode)}`,
  };
}

// ============================================================================
// One-time Exchange Code -> Pillar JWT + Refresh Token
// ============================================================================

export async function exchangeSsoCode(
  code: string,
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
) {
  const key = `sso:exchange:${code}`;
  const raw = await redis.get(key);
  if (raw) {
    await redis.del(key);
  }
  if (!raw) {
    throw new SsoError(
      "INVALID_SSO_CODE",
      "SSO exchange code is invalid or expired",
      401,
    );
  }

  const session = JSON.parse(raw) as {
    userId: string;
    tenantId: string;
    providerId: string;
    providerType: string;
  };

  return withSystemRlsBypass(async () => {
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: {
        memberships: {
          include: { tenant: true },
        },
      },
    });

    if (!user || user.isActive === false) {
      throw new SsoError(
        "ACCOUNT_DEACTIVATED",
        "User account is unavailable",
        403,
      );
    }

    const activeMembership = user.memberships.find(
      (m) => m.tenantId === session.tenantId,
    );
    if (!activeMembership) {
      throw new SsoError(
        "NO_TENANT",
        "User lacks membership in SSO tenant",
        403,
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = signJwt(
      { sub: user.id, tenantId: activeMembership.tenantId },
      { expiresIn: authConfig.jwtExpiresIn },
    );
    const refreshToken = await issueRefreshToken(prisma, user.id);

    return {
      user,
      defaultMembership: activeMembership,
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: 900,
      },
    };
  });
}
