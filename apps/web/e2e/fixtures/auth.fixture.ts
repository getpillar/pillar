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

    // 2. Login via UI
    await page.goto("/login");
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');

    // 3. Wait for dashboard to load
    await expect(page).toHaveURL("/dashboard", { timeout: 15000 });

    // 4. Yield the authenticated page
    await use(page);

    // 5. Clean up (optional, but good practice)
    // Could delete the user via API here if we had an endpoint
  },
});

export { expect } from "@playwright/test";
