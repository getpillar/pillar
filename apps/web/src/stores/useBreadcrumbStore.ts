import { create } from "zustand";

interface BreadcrumbState {
  entityNames: Record<string, string>;
  setEntityName: (id: string, name: string) => void;
}

/**
 * A global store used to resolve UUIDs in the URL bar to human-readable entity names
 * (e.g. Project IDs, Vendor IDs) without blocking rendering.
 */
export const useBreadcrumbStore = create<BreadcrumbState>((set) => ({
  entityNames: {},
  setEntityName: (id, name) =>
    set((state) => ({
      entityNames: {
        ...state.entityNames,
        [id]: name,
      },
    })),
}));
