import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LoginPage, useAuthStore } from "@/features/auth";
import { SsoCallbackPage } from "@/features/auth/pages/SsoCallbackPage";
import { SsoSettingsPage } from "@/features/settings/pages/SsoSettingsPage";
import { ssoApi } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  authApi: {
    login: vi.fn(),
  },
  buildSsoRedirectUrl: (p: string) => p,
  ssoApi: {
    discover: vi.fn(),
    exchange: vi.fn(),
    listProviders: vi.fn(),
    createProvider: vi.fn(),
    updateProvider: vi.fn(),
    deleteProvider: vi.fn(),
    listDomains: vi.fn(),
    createDomain: vi.fn(),
    verifyDomain: vi.fn(),
    deleteDomain: vi.fn(),
    listScimTokens: vi.fn(),
    createScimToken: vi.fn(),
    revokeScimToken: vi.fn(),
  },
}));

describe("INV-01: Enterprise SSO Frontend Flows", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      currentTenantId: null,
      memberships: [],
    });
  });

  it("LoginPage discovers Enterprise SSO provider by corporate email", async () => {
    const user = userEvent.setup();
    vi.mocked(ssoApi.discover).mockResolvedValue({
      data: {
        success: true,
        data: {
          found: true,
          enforceSso: false,
          tenantSlug: "acme-builders",
          tenantName: "Acme Builders",
          provider: {
            id: "prov-1",
            name: "Acme Okta",
            type: "oidc",
            loginPath: "/api/v1/sso/oidc/prov-1/login",
          },
        },
      },
    } as never);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/login"]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /sign in with enterprise sso/i }),
    );
    await user.type(
      screen.getByLabelText(/work email or organization slug/i),
      "alice@acme-builders.com",
    );
    await user.click(
      screen.getByRole("button", { name: /continue with enterprise sso/i }),
    );

    await waitFor(() => {
      expect(ssoApi.discover).toHaveBeenCalledWith({
        email: "alice@acme-builders.com",
      });
    });
  });

  it("SsoCallbackPage exchanges one-time code and authenticates into /dashboard", async () => {
    vi.mocked(ssoApi.exchange).mockResolvedValue({
      data: {
        success: true,
        data: {
          user: {
            id: "u1",
            email: "alice@acme-builders.com",
            name: "Alice",
            memberships: [
              {
                tenantId: "t1",
                tenantName: "Acme Builders",
                role: "admin",
              },
            ],
          },
          tokens: { accessToken: "jwt-123", expiresIn: 900 },
        },
      },
    } as never);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={["/sso/callback?code=valid-code-1234567890"]}
        >
          <Routes>
            <Route path="/sso/callback" element={<SsoCallbackPage />} />
            <Route
              path="/dashboard"
              element={<div>Authenticated Dashboard</div>}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/authenticated dashboard/i)).toBeInTheDocument();
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().currentTenantId).toBe("t1");
  });

  it("SsoSettingsPage displays Enterprise plan upgrade prompt when 403 UPGRADE_REQUIRED is returned", async () => {
    vi.mocked(ssoApi.listProviders).mockRejectedValue({
      response: { data: { error: { code: "UPGRADE_REQUIRED" } } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/settings/sso"]}>
          <SsoSettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/enterprise plan required for sso/i),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("link", { name: /upgrade plan in billing settings/i }),
    ).toHaveAttribute("href", "/settings/billing");
  });

  it("SsoSettingsPage renders configured IdPs, domains, and SCIM token creation", async () => {
    const user = userEvent.setup();
    vi.mocked(ssoApi.listProviders).mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            id: "prov-1",
            tenantId: "t1",
            name: "Acme Okta",
            type: "oidc",
            isEnabled: true,
            enforceSso: false,
            jitProvisioning: true,
            defaultRole: "member",
            groupRoleMapping: {},
            oidcScopes: "openid email profile",
            hasOidcClientSecret: true,
            samlWantAssertionsSigned: true,
            samlNameIdFormat:
              "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
            serviceProviderUrls: {
              callbackUrl:
                "https://app.pillar.build/api/v1/sso/oidc/prov-1/callback",
            },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      },
    } as never);
    vi.mocked(ssoApi.listDomains).mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            id: "dom-1",
            tenantId: "t1",
            domain: "acme-builders.com",
            verificationToken: "pillar-verification=abc",
            txtRecordName: "_pillar-verification.acme-builders.com",
            txtRecordValue: "pillar-verification=abc",
            status: "verified",
            createdAt: new Date().toISOString(),
          },
        ],
      },
    } as never);
    vi.mocked(ssoApi.listScimTokens).mockResolvedValue({
      data: { success: true, data: [] },
    } as never);
    vi.mocked(ssoApi.createScimToken).mockResolvedValue({
      data: {
        success: true,
        data: {
          token: {
            id: "tok-1",
            tenantId: "t1",
            name: "Okta SCIM",
            tokenPrefix: "scim_live_abcd",
            createdAt: new Date().toISOString(),
          },
          plaintextToken: "scim_live_secret_token_once",
        },
      },
    } as never);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/settings/sso"]}>
          <SsoSettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Acme Okta")).toBeInTheDocument();
    });
    expect(screen.getByText("acme-builders.com")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/scim token label/i), "Okta SCIM");
    await user.click(
      screen.getByRole("button", { name: /generate scim token/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText("scim_live_secret_token_once"),
      ).toBeInTheDocument();
    });
  });
});
