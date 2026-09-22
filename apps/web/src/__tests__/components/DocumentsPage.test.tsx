import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { DocumentsPage } from "@/features/documents/pages/DocumentsPage";
import { documentApi, projectsApi } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  projectsApi: {
    list: vi.fn(),
  },
  documentApi: {
    list: vi.fn(),
    create: vi.fn(),
    uploadFile: vi.fn(),
    getDownloadUrl: vi.fn(),
  },
}));

describe("DocumentsPage & Project Deep Link", () => {
  let queryClient: QueryClient;

  const mockProjects = [
    { id: "proj-101", name: "Skyline Residential Towers", code: "SRT-01" },
    { id: "proj-102", name: "Seaside Luxury Villas", code: "SSV-02" },
  ];

  const mockDocuments = [
    {
      id: "doc-1",
      projectId: "proj-101",
      name: "Architectural Plans Rev C.pdf",
      type: "blueprint",
      size: 4500000,
      version: 3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "doc-2",
      projectId: "proj-101",
      name: "Subcontractor Agreement.pdf",
      type: "contract",
      size: 250000,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(projectsApi.list).mockResolvedValue({
      data: {
        data: {
          items: mockProjects,
          pagination: { total: 2, page: 1, limit: 10, totalPages: 1 },
        },
      },
    } as unknown as Awaited<ReturnType<typeof projectsApi.list>>);

    vi.mocked(documentApi.list).mockResolvedValue({
      data: {
        data: mockDocuments,
      },
    } as unknown as Awaited<ReturnType<typeof documentApi.list>>);
  });

  const renderGlobalPage = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/documents"]}>
          <Routes>
            <Route path="/documents" element={<DocumentsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  const renderProjectPage = (projectId = "proj-101") => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/projects/${projectId}/documents`]}>
          <Routes>
            <Route
              path="/projects/:projectId/documents"
              element={<DocumentsPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("renders global document explorer with no project initially selected", async () => {
    renderGlobalPage();

    expect(screen.getByText("Document Management")).toBeInTheDocument();
    expect(screen.getByText("File Storage")).toBeInTheDocument();
    expect(screen.getByText("No Project Selected")).toBeInTheDocument();
    expect(
      screen.queryByText(/Back to Project Overview/i),
    ).not.toBeInTheDocument();

    const select = screen.getByRole("combobox");
    expect(select).toHaveValue("");
  });

  it("auto-selects project and displays back link when mounted via /projects/:projectId/documents", async () => {
    renderProjectPage("proj-101");

    // Verify back to project link is displayed
    const backLink = await screen.findByRole("link", {
      name: /Back to Project Overview/i,
    });
    expect(backLink).toBeInTheDocument();
    expect(backLink).toHaveAttribute("href", "/projects/proj-101");

    // Verify project selector matches route param after options load
    const select = screen.getByRole("combobox");
    await waitFor(() => {
      expect(select).toHaveValue("proj-101");
    });

    // Verify document query was executed for the project
    await waitFor(() => {
      expect(documentApi.list).toHaveBeenCalledWith("proj-101", undefined);
    });

    // Verify documents are displayed in table
    expect(
      await screen.findByText("Architectural Plans Rev C.pdf"),
    ).toBeInTheDocument();
    expect(screen.getByText("Subcontractor Agreement.pdf")).toBeInTheDocument();
  });

  it("filters documents when typing in search input", async () => {
    renderProjectPage("proj-101");

    expect(
      await screen.findByText("Architectural Plans Rev C.pdf"),
    ).toBeInTheDocument();
    expect(screen.getByText("Subcontractor Agreement.pdf")).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search files/i);
    fireEvent.change(searchInput, { target: { value: "Architectural" } });

    expect(
      screen.getByText("Architectural Plans Rev C.pdf"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Subcontractor Agreement.pdf"),
    ).not.toBeInTheDocument();
  });

  it("allows switching project in the dropdown while viewing documents", async () => {
    renderProjectPage("proj-101");

    const select = await screen.findByRole("combobox");
    await waitFor(() => {
      expect(select).toHaveValue("proj-101");
    });

    fireEvent.change(select, { target: { value: "proj-102" } });
    expect(select).toHaveValue("proj-102");

    await waitFor(() => {
      expect(documentApi.list).toHaveBeenCalledWith("proj-102", undefined);
    });
  });
});
