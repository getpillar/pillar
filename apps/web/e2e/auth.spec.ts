import { test, expect } from "@playwright/test";

test.describe("Authentication Flows", () => {
  test("user can register and see dashboard", async ({ page }) => {
    await page.goto("/register");

    const uniqueId = crypto.randomUUID();
    const email = `test-${uniqueId}@example.com`;
    const tenantName = `Acme Corp ${uniqueId}`;
    await page.fill('input[name="name"]', "Test User");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', "StrongPass123!");
    await page.fill('input[name="tenantName"]', tenantName);

    await page.click('button[type="submit"]');

    // Should redirect to dashboard
    await expect(page).toHaveURL("/dashboard", { timeout: 30000 });
    await expect(page.locator("text=Portfolio Overview")).toBeVisible({
      timeout: 30000,
    });
  });

  test("user can login and logout", async ({ page, request }) => {
    // Register via API first
    const uniqueId = crypto.randomUUID();
    const email = `test-${uniqueId}@example.com`;
    const password = "StrongPass123!";
    const tenantName = `Acme Corp ${uniqueId}`;
    const response = await request.post("/api/v1/auth/register", {
      data: {
        email,
        password,
        name: "Test User",
        tenantName,
      },
    });
    expect(
      response.ok(),
      `Registration failed: ${await response.text()}`,
    ).toBeTruthy();

    // Login via UI
    await page.goto("/login");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL("/dashboard", { timeout: 30000 });

    // Logout
    await page.click('button:has-text("Sign Out")');

    await expect(page).toHaveURL("/login");
  });
});
