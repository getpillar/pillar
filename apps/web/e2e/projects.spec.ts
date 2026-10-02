import { test, expect } from "./fixtures/auth.fixture.js";

test.describe("Projects Management", () => {
  test("user can create and view a project", async ({
    authenticatedPage: page,
  }) => {
    await page.goto("/projects");
    await page
      .locator("main")
      .locator('button:has-text("New Project")')
      .first()
      .click();

    const projectName = `New Project ${crypto.randomUUID()}`;
    const nameInput = page.locator('input[name="name"]');
    await expect(nameInput).toBeVisible();
    await nameInput.fill(projectName);
    // Select type from native Select
    await page.selectOption('select[name="projectType"]', "commercial");

    await page.click('button:has-text("Initialize")');

    // Should appear in list
    await expect(page.locator(`text=${projectName}`)).toBeVisible();

    // Click to view details
    await page.click(`text=${projectName}`);

    // Should be on project detail page
    await expect(page).toHaveURL(/\/projects\/.+/);
    await expect(page.locator("h1")).toHaveText(projectName);
  });
});
