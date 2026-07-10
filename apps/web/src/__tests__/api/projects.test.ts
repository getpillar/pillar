import { describe, it, expect, vi, type Mock } from "vitest";
import { projectsApi } from "../../lib/api/projects.api";
import { api } from "../../lib/api/core";

vi.mock("../../lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe("Projects API Client", () => {
  it("should fetch projects", async () => {
    const mockData = [{ id: "1", name: "P1" }];
    (api.get as Mock).mockResolvedValue({ data: { data: mockData } });

    const result = await projectsApi.list();

    expect(api.get).toHaveBeenCalledWith("/projects", { params: undefined });
    expect(result.data.data).toEqual(mockData);
  });

  it("should create project", async () => {
    const newProject = { name: "P2", projectType: "residential" };
    (api.post as Mock).mockResolvedValue({
      data: { data: { id: "2", ...newProject } },
    });

    const result = await projectsApi.create(
      newProject as unknown as Parameters<typeof projectsApi.create>[0],
    );

    expect(api.post).toHaveBeenCalledWith("/projects", newProject);
    expect(result.data.data.id).toBe("2");
  });
});
