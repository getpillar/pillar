import { test, expect } from "@playwright/test";

test.describe("Authentication Flows", () => {
  test("user can register and see dashboard", async ({ page }) => {
    await page.goto("/register");

    const email = `test-${Date.now()}@example.com`;
    await page.fill('input[name="name"]', "Test User");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', "StrongPass123!");
    await page.fill('input[name="tenantName"]', "Acme Corp");

    await page.click('button[type="submit"]');

    // Should redirect to dashboard
    await expect(page).toHaveURL("/dashboard");
    await expect(page.locator("text=Welcome")).toBeVisible();
  });

  test("user can login and logout", async ({ page, request }) => {
    // Register via API first
    const email = `test-${Date.now()}@example.com`;
    const password = "StrongPass123!";
    await request.post("/api/v1/auth/register", {
      data: {
        email,
        password,
        name: "Test User",
        tenantName: "Acme Corp",
      },
    });

    // Login via UI
    await page.goto("/login");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL("/dashboard");

    // Logout
    await page.click('[aria-label="User menu"]');
    await page.click("text=Logout");

    await expect(page).toHaveURL("/login");
  });
});
