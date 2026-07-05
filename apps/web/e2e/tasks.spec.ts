import { test, expect } from "./fixtures/auth.fixture.js";

test.describe("Task Management", () => {
  test("user can create and complete a task", async ({ authenticatedPage: page, request }) => {
    // Create a project via API first
    const response = await request.post("/api/v1/projects", {
      data: { name: "Task Project", projectType: "residential" },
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
    await expect(page.locator(".completed-task-list >> text=Install drywall")).toBeVisible();
  });
});
