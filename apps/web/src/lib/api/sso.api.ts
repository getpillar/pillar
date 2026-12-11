import { api } from "@/lib/api/core";
import type {
  CreateScimTokenInput,
  CreateScimTokenResponse,
  CreateSsoProviderInput,
  CreateVerifiedDomainInput,
  ScimTokenDTO,
  SsoDiscoveryResponse,
  SsoIdentityProviderDTO,
  UpdateSsoProviderInput,
  VerifiedDomainDTO,
} from "@pillar/shared";

const configuredApiOrigin = (import.meta.env.VITE_API_URL || "").replace(
  /\/+$/,
  "",
);

/**
 * Resolves a backend SSO login redirect path (e.g. `/api/v1/sso/oidc/:id/login`)
 * to a full or proxy-relative URL for full-browser IdP navigation.
 */
export function buildSsoRedirectUrl(loginPath: string): string {
  if (loginPath.startsWith("http://") || loginPath.startsWith("https://")) {
    return loginPath;
  }
  const normalizedPath = loginPath.startsWith("/")
    ? loginPath
    : `/${loginPath}`;
  return configuredApiOrigin
    ? `${configuredApiOrigin}${normalizedPath}`
    : normalizedPath;
}

export interface SsoExchangeAuthResult {
  user: {
    id: string;
    email: string;
    name: string;
    memberships: Array<{
      tenantId: string;
      tenantName: string;
      role: string;
    }>;
  };
  tokens: {
    accessToken: string;
    expiresIn: number;
  };
}

export const ssoApi = {
  discover: (params: { email?: string; slug?: string }) =>
    api.get<{ success: boolean; data: SsoDiscoveryResponse }>("/sso/discover", {
      params,
    }),

  exchange: (code: string) =>
    api.post<{ success: boolean; data: SsoExchangeAuthResult }>(
      "/sso/exchange",
      { code },
    ),

  listProviders: () =>
    api.get<{ success: boolean; data: SsoIdentityProviderDTO[] }>(
      "/sso/admin/providers",
    ),

  createProvider: (data: CreateSsoProviderInput) =>
    api.post<{ success: boolean; data: SsoIdentityProviderDTO }>(
      "/sso/admin/providers",
      data,
    ),

  updateProvider: (id: string, data: UpdateSsoProviderInput) =>
    api.patch<{ success: boolean; data: SsoIdentityProviderDTO }>(
      `/sso/admin/providers/${id}`,
      data,
    ),

  deleteProvider: (id: string) => api.delete(`/sso/admin/providers/${id}`),

  listDomains: () =>
    api.get<{ success: boolean; data: VerifiedDomainDTO[] }>(
      "/sso/admin/domains",
    ),

  createDomain: (data: CreateVerifiedDomainInput) =>
    api.post<{ success: boolean; data: VerifiedDomainDTO }>(
      "/sso/admin/domains",
      data,
    ),

  verifyDomain: (id: string) =>
    api.post<{ success: boolean; data: VerifiedDomainDTO }>(
      `/sso/admin/domains/${id}/verify`,
    ),

  deleteDomain: (id: string) => api.delete(`/sso/admin/domains/${id}`),

  listScimTokens: () =>
    api.get<{ success: boolean; data: ScimTokenDTO[] }>(
      "/sso/admin/scim-tokens",
    ),

  createScimToken: (data: CreateScimTokenInput) =>
    api.post<{ success: boolean; data: CreateScimTokenResponse }>(
      "/sso/admin/scim-tokens",
      data,
    ),

  revokeScimToken: (id: string) => api.delete(`/sso/admin/scim-tokens/${id}`),
};
