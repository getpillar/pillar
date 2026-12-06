import { test as base, expect, type Page } from "@playwright/test";

export interface AuthMembership {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  role: string;
}

export interface AuthSession {
  accessToken: string;
  tenantId: string;
  user: {
    id: string;
    email: string;
    name: string;
    memberships?: AuthMembership[];
  };
  memberships: AuthMembership[];
}

// Since this is a black-box E2E test, we use the UI or API to establish state.
// We register via page.request so the HttpOnly refreshToken cookie is stored in
// the browser context, matching SEC-08 memory-only accessToken session behavior.
export const test = base.extend<{
  authSession: AuthSession;
  authenticatedPage: Page;
}>({
  authSession: async ({ page }, use) => {
    const uniqueId = crypto.randomUUID();
    const email = `e2e-${uniqueId}@example.com`;
    const password = "E2ePassword123!";

    const response = await page.request.post("/api/v1/auth/register", {
      data: {
        email,
        password,
        name: "E2E User",
        tenantName: `E2E Tenant ${uniqueId}`,
      },
    });

    expect(
      response.ok(),
      `Registration failed: ${await response.text()}`,
    ).toBeTruthy();

    const resData = await response.json();
    const { user, tokens, tenantId } = resData.data;
    const memberships: AuthMembership[] = Array.isArray(user?.memberships)
      ? user.memberships.map(
          (m: {
            tenantId: string;
            tenantName?: string;
            tenantSlug?: string;
            role?: string;
          }) => ({
            tenantId: m.tenantId,
            tenantName: m.tenantName || "Organization",
            tenantSlug: m.tenantSlug || "",
            role: m.role || "owner",
          }),
        )
      : [];

    await use({
      accessToken: tokens.accessToken,
      tenantId,
      user,
      memberships,
    });
  },

  authenticatedPage: async ({ page, authSession }, use) => {
    // Seed non-sensitive session metadata in sessionStorage (zero JWTs)
    // so AuthBootstrap restores the in-memory accessToken from the HttpOnly cookie.
    await page.goto("/login");
    await page.evaluate(
      ({ tenantId, memberships }) => {
        sessionStorage.setItem(
          "pillar-auth",
          JSON.stringify({
            state: {
              hasSession: true,
              currentTenantId: tenantId,
              memberships,
            },
            version: 0,
          }),
        );
      },
      { tenantId: authSession.tenantId, memberships: authSession.memberships },
    );

    // Navigate to dashboard and wait for silent refresh + bootstrap to settle
    await page.goto("/dashboard");
    await expect(page).toHaveURL("/dashboard", { timeout: 15000 });

    await use(page);
  },
});

export { expect } from "@playwright/test";
