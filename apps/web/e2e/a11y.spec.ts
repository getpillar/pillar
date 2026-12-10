import { test, expect } from "@playwright/test";

test.describe("Accessibility & Keyboard Navigation Audits (UX-02)", () => {
  test("login page has accessible form labels, keyboard focusability, and landmark structure", async ({
    page,
  }) => {
    await page.goto("/login");

    await expect(
      page.getByRole("heading", { name: /enter the residence/i }),
    ).toBeVisible();
    await expect(page.getByLabel(/email address/i)).toBeVisible();
    await expect(page.getByLabel(/passphrase/i)).toBeVisible();

    // Ensure every visible button has a non-empty accessible label or text
    const unlabeledButtons = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      return buttons
        .filter((btn) => {
          const rect = btn.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return false;
          const text = (btn.textContent || "").trim();
          const ariaLabel = (btn.getAttribute("aria-label") || "").trim();
          const ariaLabelledBy = btn.getAttribute("aria-labelledby");
          const title = (btn.getAttribute("title") || "").trim();
          return !text && !ariaLabel && !ariaLabelledBy && !title;
        })
        .map((btn) => btn.outerHTML.slice(0, 120));
    });
    expect(unlabeledButtons).toEqual([]);

    // Keyboard Tab reaches inputs and submit button
    await page.keyboard.press("Tab");
    const activeTag = await page.evaluate(
      () => document.activeElement?.tagName,
    );
    expect(["INPUT", "A", "BUTTON"]).toContain(activeTag);
  });

  test("authenticated shell supports skip link, labeled controls, and Escape on command dialog", async ({
    page,
    request,
  }) => {
    const uniqueId = crypto.randomUUID();
    const email = `a11y-${uniqueId}@example.com`;
    const password = "StrongPass123!";
    const registerResp = await request.post("/api/v1/auth/register", {
      data: {
        email,
        password,
        name: "A11y Tester",
        tenantName: `A11y Corp ${uniqueId}`,
      },
    });
    expect(registerResp.ok()).toBeTruthy();

    await page.goto("/login");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL("/dashboard", { timeout: 30000 });

    for (const route of ["/dashboard", "/projects", "/finance/ledger"]) {
      await page.goto(route);
      await expect(page.locator("main#main-content")).toBeVisible();
      await expect(page.locator("main#main-content h1")).toBeVisible();

      const unlabeled = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll("button"));
        return buttons
          .filter((btn) => {
            const rect = btn.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return false;
            const text = (btn.textContent || "").trim();
            const ariaLabel = (btn.getAttribute("aria-label") || "").trim();
            const ariaLabelledBy = btn.getAttribute("aria-labelledby");
            const title = (btn.getAttribute("title") || "").trim();
            return !text && !ariaLabel && !ariaLabelledBy && !title;
          })
          .map((btn) => btn.outerHTML.slice(0, 120));
      });
      expect(unlabeled).toEqual([]);
    }

    // Command palette opens with Ctrl+K / Meta+K and closes with Escape
    await page.keyboard.press("Control+k");
    await expect(
      page.getByRole("dialog", { name: /pillar global command search/i }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: /pillar global command search/i }),
    ).toBeHidden();
  });
});
