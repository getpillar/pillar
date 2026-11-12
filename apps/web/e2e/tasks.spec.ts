import { test, expect } from "./fixtures/auth.fixture.js";

test.describe("Task Management", () => {
  test("user can create and complete a task", async ({
    authenticatedPage: page,
    request,
  }) => {
    const authState = await page.evaluate(() => {
      const storage = sessionStorage.getItem("pillar-auth");
      return storage ? JSON.parse(storage).state : {};
    });

    // Create a project via API first
    const response = await request.post("/api/v1/projects", {
      data: { name: "Task Project", projectType: "residential" },
      headers: {
        Authorization: `Bearer ${authState.accessToken}`,
        "X-Tenant-ID": authState.currentTenantId,
        "Idempotency-Key": crypto.randomUUID(),
      },
    });
    expect(
      response.ok(),
      `Project creation failed: ${await response.text()}`,
    ).toBeTruthy();
    const project = await response.json();
    const projectId = project.data.id;

    await page.goto(`/projects/${projectId}/tasks`);

    // Create task via UI
    await page.click(
      '[data-testid="create-task-button"], button:has-text("Create Task")',
    );
    await page.fill('input[name="title"]', "Install drywall");
    await page.click('form button[type="submit"]:has-text("Create Task")');

    await expect(page.locator("text=Install drywall")).toBeVisible();

    // Mark as complete
    await page.click('button[aria-label="Mark task complete"]');

    // Verify it moved to completed state
    await expect(
      page.locator(".completed-task-list >> text=Install drywall"),
    ).toBeVisible();
  });
});
