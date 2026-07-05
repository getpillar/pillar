import { test, expect } from "./fixtures/auth.fixture.js";

test.describe("Projects Management", () => {
  test("user can create and view a project", async ({ authenticatedPage: page }) => {
    await page.goto("/projects");
    await page.click("text=New Project");

    const projectName = `New Project ${Date.now()}`;
    await page.fill('input[name="name"]', projectName);
    // Select type from Radix Select
    await page.click('button[name="projectType"]');
    await page.click('text="Commercial"');

    await page.click('button:has-text("Create Project")');

    // Should appear in list
    await expect(page.locator(`text=${projectName}`)).toBeVisible();

    // Click to view details
    await page.click(`text=${projectName}`);
    
    // Should be on project detail page
    await expect(page).toHaveURL(/\/projects\/.+/);
    await expect(page.locator("h1")).toHaveText(projectName);
  });
});
