import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import {
  Role,
  SsoProviderType,
  VerifiedDomainStatus,
  type CreateSsoProviderInput,
  type SsoAssignableRole,
  type SsoIdentityProviderDTO,
} from "@pillar/shared";
import { ssoApi } from "@/lib/api";

const ssoQueryKeys = {
  providers: ["sso", "providers"] as const,
  domains: ["sso", "domains"] as const,
  scimTokens: ["sso", "scim-tokens"] as const,
};

function getApiErrorCode(error: unknown): string | undefined {
  return (error as { response?: { data?: { error?: { code?: string } } } })
    ?.response?.data?.error?.code;
}

function getApiErrorMessage(error: unknown, fallback: string): string {
  return (
    (error as { response?: { data?: { error?: { message?: string } } } })
      ?.response?.data?.error?.message || fallback
  );
}

export function SsoSettingsPage() {
  const queryClient = useQueryClient();

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // New Provider Form State
  const [showProviderForm, setShowProviderForm] = useState(false);
  const [providerType, setProviderType] = useState<SsoProviderType>(
    SsoProviderType.OIDC,
  );
  const [providerName, setProviderName] = useState("");
  const [defaultRole, setDefaultRole] = useState<SsoAssignableRole>(
    Role.Member,
  );
  const [jitProvisioning, setJitProvisioning] = useState(true);
  const [enforceSso, setEnforceSso] = useState(false);

  // OIDC inputs
  const [oidcIssuer, setOidcIssuer] = useState("");
  const [oidcClientId, setOidcClientId] = useState("");
  const [oidcClientSecret, setOidcClientSecret] = useState("");

  // SAML inputs
  const [samlEntityId, setSamlEntityId] = useState("");
  const [samlSsoUrl, setSamlSsoUrl] = useState("");
  const [samlCertificatePem, setSamlCertificatePem] = useState("");

  // Domain input
  const [newDomain, setNewDomain] = useState("");

  // SCIM Token input & newly generated secret banner
  const [newTokenName, setNewTokenName] = useState("");
  const [revealedScimToken, setRevealedScimToken] = useState<string | null>(
    null,
  );

  const providersQuery = useQuery({
    queryKey: ssoQueryKeys.providers,
    queryFn: async () => (await ssoApi.listProviders()).data.data,
    retry: false,
  });

  const upgradeRequired =
    providersQuery.isError &&
    getApiErrorCode(providersQuery.error) === "UPGRADE_REQUIRED";

  const domainsQuery = useQuery({
    queryKey: ssoQueryKeys.domains,
    queryFn: async () => (await ssoApi.listDomains()).data.data,
    enabled: !upgradeRequired,
    retry: false,
  });

  const scimTokensQuery = useQuery({
    queryKey: ssoQueryKeys.scimTokens,
    queryFn: async () => (await ssoApi.listScimTokens()).data.data,
    enabled: !upgradeRequired,
    retry: false,
  });

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setFeedback({ type: "error", message: "Clipboard copy unavailable." });
    }
  };

  const createProviderMutation = useMutation({
    mutationFn: (payload: CreateSsoProviderInput) =>
      ssoApi.createProvider(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.providers });
      setShowProviderForm(false);
      setProviderName("");
      setOidcIssuer("");
      setOidcClientId("");
      setOidcClientSecret("");
      setSamlEntityId("");
      setSamlSsoUrl("");
      setSamlCertificatePem("");
      setFeedback({
        type: "success",
        message: "Identity provider configured and active.",
      });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to save identity provider."),
      });
    },
  });

  const toggleProviderMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      ssoApi.updateProvider(id, { isEnabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.providers });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to update provider status."),
      });
    },
  });

  const deleteProviderMutation = useMutation({
    mutationFn: (id: string) => ssoApi.deleteProvider(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.providers });
      setFeedback({ type: "success", message: "Identity provider removed." });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to delete provider."),
      });
    },
  });

  const createDomainMutation = useMutation({
    mutationFn: (domain: string) => ssoApi.createDomain({ domain }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.domains });
      setNewDomain("");
      setFeedback({
        type: "success",
        message:
          "Domain added. Publish the TXT record below and click Verify DNS.",
      });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to register domain."),
      });
    },
  });

  const verifyDomainMutation = useMutation({
    mutationFn: (id: string) => ssoApi.verifyDomain(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.domains });
      setFeedback({
        type: "success",
        message: "DNS TXT ownership verified successfully.",
      });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(
          err,
          "DNS TXT verification record not detected yet.",
        ),
      });
    },
  });

  const deleteDomainMutation = useMutation({
    mutationFn: (id: string) => ssoApi.deleteDomain(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.domains });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to remove domain."),
      });
    },
  });

  const createScimTokenMutation = useMutation({
    mutationFn: (name: string) => ssoApi.createScimToken({ name }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.scimTokens });
      setNewTokenName("");
      setRevealedScimToken(res.data.data.plaintextToken);
      setFeedback({
        type: "success",
        message: "SCIM 2.0 bearer token generated. Copy it now.",
      });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to generate SCIM token."),
      });
    },
  });

  const revokeScimTokenMutation = useMutation({
    mutationFn: (id: string) => ssoApi.revokeScimToken(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ssoQueryKeys.scimTokens });
      setFeedback({ type: "success", message: "SCIM token revoked." });
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        message: getApiErrorMessage(err, "Failed to revoke SCIM token."),
      });
    },
  });

  const handleCreateProvider = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (providerType === SsoProviderType.OIDC) {
      createProviderMutation.mutate({
        name: providerName,
        type: SsoProviderType.OIDC,
        isEnabled: true,
        enforceSso,
        jitProvisioning,
        defaultRole,
        groupRoleMapping: {},
        oidcIssuer,
        oidcClientId,
        oidcClientSecret,
        oidcScopes: "openid email profile",
        samlWantAssertionsSigned: true,
        samlNameIdFormat:
          "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
      });
      return;
    }

    createProviderMutation.mutate({
      name: providerName,
      type: SsoProviderType.SAML,
      isEnabled: true,
      enforceSso,
      jitProvisioning,
      defaultRole,
      groupRoleMapping: {},
      oidcScopes: "openid email profile",
      samlEntityId,
      samlSsoUrl,
      samlCertificatePem,
      samlWantAssertionsSigned: true,
      samlNameIdFormat:
        "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
    });
  };

  if (providersQuery.isLoading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[320px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
        <span className="ml-3 text-sm text-slate-600">
          Loading Enterprise SSO &amp; SCIM configuration...
        </span>
      </div>
    );
  }

  if (upgradeRequired) {
    return (
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 flex items-start gap-4">
          <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h1 className="text-lg font-semibold text-slate-900">
              Enterprise Plan Required for SSO &amp; SCIM 2.0
            </h1>
            <p className="text-sm text-slate-700">
              Single Sign-On (SAML 2.0 &amp; OpenID Connect), corporate domain
              verification, and SCIM 2.0 directory sync are available
              exclusively on the Pillar Enterprise plan.
            </p>
            <div className="pt-2">
              <Link
                to="/settings/billing"
                className="inline-flex items-center px-4 py-2 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                Upgrade Plan in Billing Settings
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (providersQuery.isError) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {getApiErrorMessage(
            providersQuery.error,
            "Failed to load Enterprise SSO settings.",
          )}
        </div>
      </div>
    );
  }

  const providers: SsoIdentityProviderDTO[] = providersQuery.data ?? [];
  const domains = domainsQuery.data ?? [];
  const scimTokens = scimTokensQuery.data ?? [];
  const scimBaseUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/v1/scim/v2`
      : "/api/v1/scim/v2";

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">
          Enterprise SSO &amp; SCIM Provisioning
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure SAML 2.0 or OpenID Connect identity providers, verify
          corporate email domains via DNS TXT, and manage SCIM 2.0 directory
          sync tokens.
        </p>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-md px-4 py-3 text-sm border ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Identity Providers */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-slate-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Identity Providers
              </h2>
              <p className="text-xs text-slate-500">
                Connect Okta, Microsoft Entra ID, Google Workspace, or Keycloak.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowProviderForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
          >
            <Plus className="w-4 h-4" />
            Add Identity Provider
          </button>
        </div>

        {showProviderForm && (
          <form
            onSubmit={handleCreateProvider}
            className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="sso-provider-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Connection Name
                </label>
                <input
                  id="sso-provider-name"
                  type="text"
                  required
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value)}
                  placeholder="Acme Okta SSO"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="sso-provider-type"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Protocol
                </label>
                <select
                  id="sso-provider-type"
                  value={providerType}
                  onChange={(e) =>
                    setProviderType(e.target.value as SsoProviderType)
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value={SsoProviderType.OIDC}>
                    OpenID Connect (OIDC)
                  </option>
                  <option value={SsoProviderType.SAML}>SAML 2.0</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="sso-default-role"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Default JIT Role
                </label>
                <select
                  id="sso-default-role"
                  value={defaultRole}
                  onChange={(e) =>
                    setDefaultRole(e.target.value as SsoAssignableRole)
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value={Role.Viewer}>Viewer</option>
                  <option value={Role.Member}>Member</option>
                  <option value={Role.Manager}>Manager</option>
                  <option value={Role.Admin}>Admin</option>
                </select>
              </div>
            </div>

            {providerType === SsoProviderType.OIDC ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="oidc-issuer"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Issuer URL
                  </label>
                  <input
                    id="oidc-issuer"
                    type="url"
                    required
                    value={oidcIssuer}
                    onChange={(e) => setOidcIssuer(e.target.value)}
                    placeholder="https://acme.okta.com/oauth2/default"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="oidc-client-id"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Client ID
                  </label>
                  <input
                    id="oidc-client-id"
                    type="text"
                    required
                    value={oidcClientId}
                    onChange={(e) => setOidcClientId(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="oidc-client-secret"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Client Secret
                  </label>
                  <input
                    id="oidc-client-secret"
                    type="password"
                    required
                    value={oidcClientSecret}
                    onChange={(e) => setOidcClientSecret(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="saml-entity-id"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      IdP Entity ID
                    </label>
                    <input
                      id="saml-entity-id"
                      type="text"
                      required
                      value={samlEntityId}
                      onChange={(e) => setSamlEntityId(e.target.value)}
                      placeholder="https://idp.acme.com/saml/metadata"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="saml-sso-url"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      IdP SSO URL (HTTP-Redirect / POST)
                    </label>
                    <input
                      id="saml-sso-url"
                      type="url"
                      required
                      value={samlSsoUrl}
                      onChange={(e) => setSamlSsoUrl(e.target.value)}
                      placeholder="https://idp.acme.com/saml/sso"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="saml-cert-pem"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    IdP X.509 Signing Certificate (PEM)
                  </label>
                  <textarea
                    id="saml-cert-pem"
                    rows={4}
                    required
                    value={samlCertificatePem}
                    onChange={(e) => setSamlCertificatePem(e.target.value)}
                    placeholder="-----BEGIN CERTIFICATE-----..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono bg-white"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={jitProvisioning}
                  onChange={(e) => setJitProvisioning(e.target.checked)}
                />
                Enable Just-in-Time (JIT) provisioning
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={enforceSso}
                  onChange={(e) => setEnforceSso(e.target.checked)}
                />
                Require SSO on login discovery
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProviderForm(false)}
                className="px-3 py-1.5 text-sm text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createProviderMutation.isPending}
                className="px-4 py-1.5 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                {createProviderMutation.isPending
                  ? "Saving..."
                  : "Save Provider"}
              </button>
            </div>
          </form>
        )}

        {providers.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            No SSO identity providers configured yet. Add an OIDC or SAML 2.0
            connection above.
          </p>
        ) : (
          <div className="space-y-3">
            {providers.map((provider) => (
              <div
                key={provider.id}
                className="rounded-md border border-slate-200 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-slate-900">
                      {provider.name}
                    </span>
                    <span className="px-2 py-0.5 text-xs uppercase rounded bg-slate-100 text-slate-700 font-medium">
                      {provider.type}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-xs rounded font-medium ${
                        provider.isEnabled
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {provider.isEnabled ? "Active" : "Disabled"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        toggleProviderMutation.mutate({
                          id: provider.id,
                          isEnabled: !provider.isEnabled,
                        })
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      {provider.isEnabled ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${provider.name}`}
                      onClick={() => deleteProviderMutation.mutate(provider.id)}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-600">
                  {provider.serviceProviderUrls.callbackUrl && (
                    <div className="flex items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 rounded">
                      <span className="truncate">
                        <strong>Callback URL:</strong>{" "}
                        {provider.serviceProviderUrls.callbackUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(
                            `cb-${provider.id}`,
                            provider.serviceProviderUrls.callbackUrl!,
                          )
                        }
                        className="text-slate-500 hover:text-slate-900 shrink-0"
                      >
                        {copiedKey === `cb-${provider.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                  {provider.serviceProviderUrls.acsUrl && (
                    <div className="flex items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 rounded">
                      <span className="truncate">
                        <strong>ACS URL:</strong>{" "}
                        {provider.serviceProviderUrls.acsUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(
                            `acs-${provider.id}`,
                            provider.serviceProviderUrls.acsUrl!,
                          )
                        }
                        className="text-slate-500 hover:text-slate-900 shrink-0"
                      >
                        {copiedKey === `acs-${provider.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                  {provider.serviceProviderUrls.metadataUrl && (
                    <div className="flex items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 rounded">
                      <span className="truncate">
                        <strong>SP Metadata:</strong>{" "}
                        {provider.serviceProviderUrls.metadataUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(
                            `md-${provider.id}`,
                            provider.serviceProviderUrls.metadataUrl!,
                          )
                        }
                        className="text-slate-500 hover:text-slate-900 shrink-0"
                      >
                        {copiedKey === `md-${provider.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verified Corporate Domains */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Globe className="w-5 h-5 text-slate-700" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Verified Email Domains
            </h2>
            <p className="text-xs text-slate-500">
              Prove DNS ownership before users with your corporate email domain
              can authenticate via SSO.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newDomain.trim()) return;
            createDomainMutation.mutate(newDomain.trim());
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            aria-label="Corporate domain name"
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="acme-builders.com"
            className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={createDomainMutation.isPending}
            className="px-4 py-2 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            Add Domain
          </button>
        </form>

        {domains.length === 0 ? (
          <p className="text-sm text-slate-500">
            No corporate domains registered yet.
          </p>
        ) : (
          <div className="space-y-3">
            {domains.map((domain) => (
              <div
                key={domain.id}
                className="rounded-md border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">
                      {domain.domain}
                    </span>
                    {domain.status === VerifiedDomainStatus.VERIFIED ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded bg-emerald-50 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-xs rounded bg-amber-50 text-amber-700 font-medium">
                        Pending DNS TXT
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-slate-600">
                    TXT {domain.txtRecordName} = &quot;{domain.txtRecordValue}
                    &quot;
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {domain.status !== VerifiedDomainStatus.VERIFIED && (
                    <button
                      type="button"
                      onClick={() => verifyDomainMutation.mutate(domain.id)}
                      disabled={verifyDomainMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Verify DNS
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove domain ${domain.domain}`}
                    onClick={() => deleteDomainMutation.mutate(domain.id)}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SCIM 2.0 Provisioning Tokens */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-slate-700" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              SCIM 2.0 Directory Provisioning
            </h2>
            <p className="text-xs text-slate-500">
              Base URL:{" "}
              <code className="bg-slate-100 px-1.5 py-0.5 rounded">
                {scimBaseUrl}
              </code>
            </p>
          </div>
        </div>

        {revealedScimToken && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-4 space-y-2">
            <p className="text-xs font-medium text-amber-900">
              Copy this SCIM bearer token now — it will not be shown again:
            </p>
            <div className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded px-3 py-2">
              <code className="text-xs font-mono break-all text-slate-900">
                {revealedScimToken}
              </code>
              <button
                type="button"
                onClick={() => copyValue("scim-secret", revealedScimToken)}
                className="text-slate-600 hover:text-slate-900 shrink-0"
              >
                {copiedKey === "scim-secret" ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newTokenName.trim()) return;
            createScimTokenMutation.mutate(newTokenName.trim());
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            aria-label="SCIM token label"
            value={newTokenName}
            onChange={(e) => setNewTokenName(e.target.value)}
            placeholder="Okta SCIM Production Sync"
            className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={createScimTokenMutation.isPending}
            className="px-4 py-2 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            Generate SCIM Token
          </button>
        </form>

        {scimTokens.length === 0 ? (
          <p className="text-sm text-slate-500">
            No SCIM bearer tokens created yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {scimTokens.map((tok) => (
              <div
                key={tok.id}
                className="p-3.5 flex items-center justify-between gap-4 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{tok.name}</p>
                  <p className="text-xs text-slate-500 font-mono">
                    {tok.tokenPrefix}... •{" "}
                    {tok.revokedAt ? "Revoked" : "Active"}
                  </p>
                </div>
                {!tok.revokedAt && (
                  <button
                    type="button"
                    onClick={() => revokeScimTokenMutation.mutate(tok.id)}
                    className="px-3 py-1 rounded border border-red-200 text-xs text-red-700 hover:bg-red-50"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
