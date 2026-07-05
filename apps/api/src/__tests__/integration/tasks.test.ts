import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  seedTask,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Tasks API", () => {
  let app: FastifyInstance;
  let token: string;

  let projectId: string;
  let taskId: string;

  beforeAll(async () => {
    const testApp = await createTestApp();
    app = testApp.app;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeAll(async () => {
    await cleanDatabase();
    const auth = await createAuthenticatedUser(app);
    token = auth.accessToken;

    const project = await seedProject(app, token);
    projectId = project.id;
    
    const task = await seedTask(app, token, projectId);
    taskId = task.id;
  });

  it("POST /tasks should create under valid project", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/tasks",
      headers: { Authorization: `Bearer ${token}` },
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
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/tasks",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        priority: "high",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /tasks should return 400 Validation Error if priority is invalid", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/tasks",
      headers: { Authorization: `Bearer ${token}` },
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
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/tasks",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId: fakeId,
        title: "Bad Task",
      },
    });

    expect(response.statusCode).toBe(404);
  });

  it("PATCH /tasks/:id should return 404 for invalid task ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/tasks/${fakeId}`,
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        status: "in_progress",
      },
    });

    expect(response.statusCode).toBe(404);
  });

  it("PATCH /tasks/:id should update status", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/tasks/${taskId}`,
      headers: { Authorization: `Bearer ${token}` },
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

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/tasks/${task.id}/complete`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("completed");
    expect(data.completedAt).not.toBeNull();
  });

  it("DELETE /tasks/:id should delete task", async () => {
    const task = await seedTask(app, token, projectId);

    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/tasks/${task.id}`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(204);
  });
});
