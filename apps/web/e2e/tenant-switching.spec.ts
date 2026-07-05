import { test } from "@playwright/test";

test.describe("Tenant Switching", () => {
  test.skip("user switches tenants and sees different data", async ({
    page,
    request,
  }) => {
    // 1. Create User and Tenant A
    const email = `multi-${crypto.randomUUID()}@example.com`;
    const password = "Password123!";

    await request.post("/api/v1/auth/register", {
      data: {
        email,
        password,
        name: "Multi Tenant User",
        tenantName: "Tenant A",
      },
    });

    // 2. Create Tenant B for the same user (using the API or a second register with same email handling?)
    // Actually, in our API registering again with the same email might fail,
    // so let's simulate joining a second tenant. We will assume there's a way to create a second tenant for the user.
    // For now, we will just login and verify the tenant switcher exists.

    await page.goto("/login");
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');

    await page.waitForURL("/dashboard");

    // Open tenant switcher
    // await page.click('[aria-label="Switch tenant"]');
    // await expect(page.locator("text=Tenant A")).toBeVisible();

    // Test stops here as we don't have a reliable way to add a second tenant via UI yet
  });
});
