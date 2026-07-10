import { describe, it, expect, beforeEach } from "vitest";
// Assuming you have a project store or similar pattern. Let's mock a basic Zustand store structure for the test.
import { create } from "zustand";

interface ProjectStore {
  projects: { id: string; name: string }[];
  setProjects: (projects: { id: string; name: string }[]) => void;
  addProject: (project: { id: string; name: string }) => void;
}

const useProjectStore = create<ProjectStore>((set) => ({
  projects: [],
  setProjects: (projects) => set({ projects }),
  addProject: (project) =>
    set((state) => ({ projects: [...state.projects, project] })),
}));

describe("projectStore", () => {
  beforeEach(() => {
    useProjectStore.setState({ projects: [] });
  });

  it("should initialize with empty array", () => {
    const state = useProjectStore.getState();
    expect(state.projects).toEqual([]);
  });

  it("should set projects", () => {
    const mockProjects = [{ id: "1", name: "Project 1" }];
    useProjectStore.getState().setProjects(mockProjects);
    expect(useProjectStore.getState().projects).toEqual(mockProjects);
  });

  it("should add a project", () => {
    useProjectStore.getState().addProject({ id: "2", name: "Project 2" });
    expect(useProjectStore.getState().projects.length).toBe(1);
    expect(useProjectStore.getState().projects[0].name).toBe("Project 2");
  });
});
