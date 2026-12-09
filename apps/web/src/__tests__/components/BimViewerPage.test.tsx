import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BimViewerPage } from "@/features/bim/pages/BimViewerPage";
import { bimApi } from "@/lib/api/bim.api";
import { buildSampleStructuralBayGlb } from "@/features/bim/utils/sampleGltfBuilder";

vi.mock("@/lib/api/bim.api", () => ({
  bimApi: {
    getBimModels: vi.fn(),
    getBimModel: vi.fn(),
    createBimModel: vi.fn(),
    uploadBimModel: vi.fn(),
    deleteBimModel: vi.fn(),
    fetchModelBinary: vi.fn(),
    createClash: vi.fn(),
    updateClash: vi.fn(),
  },
}));

vi.mock("@/features/projects/hooks/useProjects", () => ({
  useProjectsList: () => ({
    projects: [{ id: "proj-1", name: "Downtown Tower" }],
    isLoading: false,
  }),
}));

describe("[PROD-01] BimViewerPage — Real Three.js WebGL Engine & Honest Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    // jsdom lacks ResizeObserver by default
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const renderPage = () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/projects/proj-1/bim"]}>
          <Routes>
            <Route
              path="/projects/:projectId/bim"
              element={<BimViewerPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("never renders the removed CSS spinning cube mock or fake WebGL Renderer Active badge", async () => {
    vi.mocked(bimApi.getBimModels).mockResolvedValue([
      {
        id: "model-1",
        tenantId: "t-1",
        projectId: "proj-1",
        name: "Tower A Core",
        fileUrl: "https://example.com/tower.ifc",
        version: 1,
        urn: null,
        uploadedBy: "user-1",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    vi.mocked(bimApi.getBimModel).mockResolvedValue({
      id: "model-1",
      tenantId: "t-1",
      projectId: "proj-1",
      name: "Tower A Core",
      fileUrl: "https://example.com/tower.ifc",
      version: 1,
      urn: null,
      uploadedBy: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
      clashes: [
        {
          id: "clash-1",
          bimModelId: "model-1",
          title: "Duct vs Beam B1",
          description: "Clearance below minimum",
          status: "open",
          x: 1.5,
          y: 3.2,
          z: -0.5,
          reportedBy: "user-1",
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    });

    const { container } = renderPage();

    await waitFor(() => {
      expect(screen.getByText("Duct vs Beam B1")).toBeInTheDocument();
    });

    // Old CSS cube mock must be permanently gone
    expect(screen.queryByText("FRONT")).not.toBeInTheDocument();
    expect(screen.queryByText("WebGL Renderer Active")).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain("spin_10s_linear_infinite");
  });

  it("opens functional Upload Modal, Layers panel, and Settings panel", async () => {
    vi.mocked(bimApi.getBimModels).mockResolvedValue([]);
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Upload 3D Model")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Upload 3D Model"));
    expect(screen.getByText("Add 3D BIM Model")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Close upload modal"));

    fireEvent.click(screen.getByLabelText("Toggle layers panel"));
    expect(screen.getByText("Scene Layers")).toBeInTheDocument();
    expect(screen.getByText("3D Structural Meshes")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Toggle viewer settings"));
    expect(screen.getByText("Renderer Settings")).toBeInTheDocument();
    expect(screen.getByText("Wireframe Overlay")).toBeInTheDocument();
  });

  it("resolves clashes via bimApi.updateClash", async () => {
    vi.mocked(bimApi.getBimModels).mockResolvedValue([
      {
        id: "model-1",
        tenantId: "t-1",
        projectId: "proj-1",
        name: "Structural Bay",
        fileUrl: "https://example.com/bay.glb",
        version: 1,
        urn: null,
        uploadedBy: "user-1",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    vi.mocked(bimApi.getBimModel).mockResolvedValue({
      id: "model-1",
      tenantId: "t-1",
      projectId: "proj-1",
      name: "Structural Bay",
      fileUrl: "https://example.com/bay.glb",
      version: 1,
      urn: null,
      uploadedBy: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
      clashes: [
        {
          id: "clash-1",
          bimModelId: "model-1",
          title: "Conduit Clash",
          description: "Needs reroute",
          status: "open",
          x: 0,
          y: 2,
          z: 0,
          reportedBy: "user-1",
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    });
    vi.mocked(bimApi.updateClash).mockResolvedValue({
      id: "clash-1",
      bimModelId: "model-1",
      title: "Conduit Clash",
      description: "Needs reroute",
      status: "resolved",
      x: 0,
      y: 2,
      z: 0,
      reportedBy: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Resolve")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Resolve"));

    await waitFor(() => {
      expect(bimApi.updateClash).toHaveBeenCalledWith("model-1", "clash-1", {
        status: "resolved",
      });
    });
  });

  it("renders disabled notice when VITE_BIM_VIEWER_ENABLED is false", () => {
    vi.stubEnv("VITE_BIM_VIEWER_ENABLED", "false");
    renderPage();

    expect(screen.getByText("BIM 3D Viewer Disabled")).toBeInTheDocument();
  });

  it("exports a genuine binary glTF (.glb) structural fixture with glTF magic header", async () => {
    const buffer = await buildSampleStructuralBayGlb();
    const view = new DataView(buffer);
    const magic = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3),
    );
    expect(magic).toBe("glTF");
    expect(view.getUint32(4, true)).toBe(2);
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });
});
