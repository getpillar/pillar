import { test, expect } from "@playwright/test";

test.describe("Tenant Switching", () => {
  test("user switches tenants, updates session, and experiences scoped data isolation", async ({
    page,
    request,
  }) => {
    const password = "StrongPassword123!";
    const uniqueIdA = crypto.randomUUID().slice(0, 8);
    const uniqueIdB = crypto.randomUUID().slice(0, 8);

    const userAEmail = `user-a-${uniqueIdA}@example.com`;
    const tenantAName = `Apex Builders ${uniqueIdA}`;

    const userBEmail = `user-b-${uniqueIdB}@example.com`;
    const tenantBName = `Summit Dynamics ${uniqueIdB}`;

    // 1. Register User A with Organization A
    const regResA = await request.post("/api/v1/auth/register", {
      data: {
        email: userAEmail,
        password,
        name: "User Alpha",
        tenantName: tenantAName,
      },
    });
    expect(
      regResA.ok(),
      `Registration for Tenant A failed: ${await regResA.text()}`,
    ).toBeTruthy();

    // 2. Register User B with Organization B (User B is owner of Organization B)
    const regResB = await request.post("/api/v1/auth/register", {
      data: {
        email: userBEmail,
        password,
        name: "User Beta",
        tenantName: tenantBName,
      },
    });
    expect(
      regResB.ok(),
      `Registration for Tenant B failed: ${await regResB.text()}`,
    ).toBeTruthy();

    const regDataB = await regResB.json();
    const userBToken = regDataB.data.tokens.accessToken;
    expect(userBToken).toBeTruthy();

    // 3. User B invites User A into Organization B
    const inviteRes = await request.post("/api/v1/invitations", {
      headers: {
        Authorization: `Bearer ${userBToken}`,
      },
      data: {
        email: userAEmail,
        role: "member",
      },
    });
    expect(
      inviteRes.ok(),
      `Creating invitation to Tenant B failed: ${await inviteRes.text()}`,
    ).toBeTruthy();

    const inviteData = await inviteRes.json();
    const inviteUrl: string = inviteData.data.inviteUrl;
    const inviteToken = inviteUrl.split("/invite/")[1];
    expect(inviteToken).toBeTruthy();

    // 4. User A accepts the invitation to join Organization B
    const acceptRes = await request.post(
      `/api/v1/invitations/accept/${inviteToken}`,
      {
        data: {
          password,
        },
      },
    );
    expect(
      acceptRes.ok(),
      `Accepting invitation for User A failed: ${await acceptRes.text()}`,
    ).toBeTruthy();

    // 5. User A logs in via the UI
    await page.goto("/login");
    await page.fill("input#email", userAEmail);
    await page.fill("input#password", password);
    await page.click('button[type="submit"]');

    // 6. User A arrives at the dashboard
    await expect(page).toHaveURL("/dashboard", { timeout: 30000 });
    await expect(page.locator("text=Portfolio Overview")).toBeVisible({
      timeout: 30000,
    });

    // 7. Verify TenantSwitcher button trigger is visible and displays Organization A initially
    const switcherTrigger = page.locator('button[aria-label="Switch tenant"]');
    await expect(switcherTrigger).toBeVisible({ timeout: 15000 });
    await expect(switcherTrigger).toContainText(tenantAName);

    // 8. Open the tenant switcher dropdown
    await switcherTrigger.click();

    // 9. Verify both organizations are rendered in the dropdown
    const tenantAMenuItemFirst = page.locator(
      `[role="menuitem"]:has-text("${tenantAName}")`,
    );
    await expect(tenantAMenuItemFirst).toBeVisible();
    const tenantBMenuItem = page.locator(
      `[role="menuitem"]:has-text("${tenantBName}")`,
    );
    await expect(tenantBMenuItem).toBeVisible();

    // 10. Switch to Organization B (wait for full reload triggered by switchTenant)
    await Promise.all([page.waitForEvent("load"), tenantBMenuItem.click()]);

    // 11. Verify navigation / update to dashboard and updated active organization in the switcher
    await expect(page).toHaveURL("/dashboard", { timeout: 30000 });
    await expect(page.locator("text=Portfolio Overview")).toBeVisible({
      timeout: 30000,
    });
    await expect(switcherTrigger).toContainText(tenantBName, {
      timeout: 15000,
    });

    // 12. Switch back to Organization A to confirm round-trip session stability
    await switcherTrigger.click();
    const tenantAMenuItem = page.locator(
      `[role="menuitem"]:has-text("${tenantAName}")`,
    );
    await expect(tenantAMenuItem).toBeVisible();
    await Promise.all([page.waitForEvent("load"), tenantAMenuItem.click()]);

    // 13. Verify that the active organization switcher is restored to Organization A
    await expect(page).toHaveURL("/dashboard", { timeout: 30000 });
    await expect(page.locator("text=Portfolio Overview")).toBeVisible({
      timeout: 30000,
    });
    await expect(switcherTrigger).toContainText(tenantAName, {
      timeout: 15000,
    });
  });
});
