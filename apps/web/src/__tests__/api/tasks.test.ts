import { describe, it, expect, vi, type Mock } from "vitest";
import { tasksApi } from "@/lib/api/tasks.api";
import { api } from "@/lib/api/core";

vi.mock("../../lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Tasks API Client", () => {
  it("should list tasks by project", async () => {
    const mockTasks = [
      { id: "task-1", title: "Site Excavation", status: "pending" },
    ];
    (api.get as Mock).mockResolvedValue({ data: { data: mockTasks } });

    const result = await tasksApi.listByProject("proj-123");

    expect(api.get).toHaveBeenCalledWith("/tasks/projects/proj-123");
    expect(result.data.data).toEqual(mockTasks);
  });

  it("should create a new task", async () => {
    const payload = {
      projectId: "proj-123",
      title: "Foundation Footings",
      priority: "high" as const,
    };
    (api.post as Mock).mockResolvedValue({
      data: { data: { id: "task-2", ...payload } },
    });

    const result = await tasksApi.create(payload);

    expect(api.post).toHaveBeenCalledWith("/tasks", payload);
    expect(result.data.data.id).toBe("task-2");
  });

  it("should update task progress", async () => {
    (api.patch as Mock).mockResolvedValue({
      data: { data: { id: "task-1", progressPercent: 75 } },
    });

    const result = await tasksApi.updateProgress("task-1", 75);

    expect(api.patch).toHaveBeenCalledWith("/tasks/task-1/progress", {
      progressPercent: 75,
    });
    expect(result.data.data.progressPercent).toBe(75);
  });

  it("should fetch CPM analysis", async () => {
    const mockCpm = {
      totalDurationDays: 45,
      criticalPathTaskIds: ["task-1"],
      tasks: [],
    };
    (api.get as Mock).mockResolvedValue({ data: { data: mockCpm } });

    const result = await tasksApi.getCpm("proj-123");

    expect(api.get).toHaveBeenCalledWith("/tasks/projects/proj-123/cpm");
    expect(result.data.data.totalDurationDays).toBe(45);
  });

  it("should complete task", async () => {
    (api.post as Mock).mockResolvedValue({
      data: { data: { id: "task-1", status: "completed" } },
    });

    const result = await tasksApi.complete("task-1");

    expect(api.post).toHaveBeenCalledWith("/tasks/task-1/complete");
    expect(result.data.data.status).toBe("completed");
  });

  it("should delete task", async () => {
    (api.delete as Mock).mockResolvedValue({ data: {} });

    await tasksApi.delete("task-1");

    expect(api.delete).toHaveBeenCalledWith("/tasks/task-1");
  });
});
