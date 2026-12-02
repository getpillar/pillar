import { test as base, expect } from "@playwright/test";

// Since this is a black-box E2E test, we use the UI or API to establish state.
// We'll create a fixture that logs in a user and saves the state.

export const test = base.extend<{
  authenticatedPage: import("@playwright/test").Page;
}>({
  authenticatedPage: async ({ page, request }, use) => {
    // 1. Register a test user via API
    const uniqueId = crypto.randomUUID();
    const email = `e2e-${uniqueId}@example.com`;
    const password = "E2ePassword123!";

    const response = await request.post("/api/v1/auth/register", {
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
    const memberships = Array.isArray(user?.memberships)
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

    // 2. Seed session storage auth state for fast, reliable E2E test setup
    await page.goto("/login");
    await page.evaluate(
      ({ user, tokens, tenantId, memberships }) => {
        sessionStorage.setItem(
          "pillar-auth",
          JSON.stringify({
            state: {
              user,
              accessToken: tokens.accessToken,
              refreshToken: tokens.refreshToken,
              currentTenantId: tenantId,
              memberships,
              isAuthenticated: true,
              isLoading: false,
            },
            version: 0,
          }),
        );
      },
      { user, tokens, tenantId, memberships },
    );

    // 3. Navigate directly to dashboard
    await page.goto("/dashboard");
    await expect(page).toHaveURL("/dashboard", { timeout: 15000 });

    // 4. Yield the authenticated page
    await use(page);

    // 5. Clean up (optional, but good practice)
    // Could delete the user via API here if we had an endpoint
  },
});

export { expect } from "@playwright/test";
