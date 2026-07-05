import { describe, it, expect, beforeEach } from "vitest";
import { create } from "zustand";

interface UIStore {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
}

const useUIStore = create<UIStore>((set) => ({
  sidebarOpen: true,
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
}));

describe("uiStore", () => {
  beforeEach(() => {
    useUIStore.setState({ sidebarOpen: true });
  });

  it("should toggle sidebar", () => {
    expect(useUIStore.getState().sidebarOpen).toBe(true);
    
    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarOpen).toBe(false);
    
    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarOpen).toBe(true);
  });
});
