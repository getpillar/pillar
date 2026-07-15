import { test, expect } from "./fixtures/auth.fixture.js";

test.describe("Task Management", () => {
  // TODO: Un-skip this test when the frontend Task Creation UI is implemented.
  test.skip("user can create and complete a task", async ({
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
      },
    });
    const project = await response.json();
    const projectId = project.data.id;

    await page.goto(`/projects/${projectId}/tasks`);

    // Create task via UI
    await page.click("text=Add Task");
    await page.fill('input[name="title"]', "Install drywall");
    await page.click('button:has-text("Create Task")');

    await expect(page.locator("text=Install drywall")).toBeVisible();

    // Mark as complete
    await page.click('button[aria-label="Mark task complete"]'); // Assuming this exists

    // Verify it moved to completed state
    await expect(
      page.locator(".completed-task-list >> text=Install drywall"),
    ).toBeVisible();
  });
});
