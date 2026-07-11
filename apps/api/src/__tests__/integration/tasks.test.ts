import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  seedTask,
} from "@/__tests__/helpers/test-helpers.js";

describe("Tasks API", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;
  let taskId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;
    // Task needs to be seeded specifically since it isn't in TestContext by default,
    // actually, let's keep seedTask here or add it to TestContext. We can just seed it here.
    const task = await seedTask(app, token, projectId);
    taskId = task.id;
  });

  it("POST /tasks should create under valid project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/tasks",
      payload: {
        projectId,
        title: "Another Task",
        priority: "high",
        status: "todo",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.projectId).toBe(projectId);
    expect(data.title).toBe("Another Task");
    expect(data).toHaveProperty("status", "pending");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /tasks should return 400 Validation Error if title is missing", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/tasks",
      payload: {
        projectId,
        priority: "high",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /tasks should return 400 Validation Error if priority is invalid", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/tasks",
      payload: {
        projectId,
        title: "Test",
        priority: "invalid_priority",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /tasks should return 404 for invalid project", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/tasks",
      payload: {
        projectId: fakeId,
        title: "Bad Task",
      },
    });

    expect(response.statusCode).toBe(404);
  });

  it("PATCH /tasks/:id should return 404 for invalid task ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/tasks/${fakeId}`,
      payload: {
        status: "in_progress",
      },
    });

    expect(response.statusCode).toBe(404);
  });

  it("PATCH /tasks/:id should update status", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/tasks/${taskId}`,
      payload: {
        status: "in_progress",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("in_progress");
  });

  it("POST /tasks/:id/complete should set status and completedAt", async () => {
    const task = await seedTask(app, token, projectId);

    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/tasks/${task.id}/complete`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("completed");
    expect(data.completedAt).not.toBeNull();
  });

  it("DELETE /tasks/:id should delete task", async () => {
    const task = await seedTask(app, token, projectId);

    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/tasks/${task.id}`,
    });

    expect(response.statusCode).toBe(204);
  });
});
