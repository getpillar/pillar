import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AuthUser } from "@pillar/shared";
import { OnboardingPage } from "@/features/auth/pages/OnboardingPage";
import { useAuthStore } from "@/features/auth";
import { authApi } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  authApi: {
    createOrganization: vi.fn(),
  },
}));

describe("OnboardingPage Component (UX-01)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    useAuthStore.setState({
      user: {
        id: "user-1",
        email: "newuser@example.com",
        name: "New User",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as unknown as AuthUser,
      accessToken: "token-abc",
      isAuthenticated: true,
      isLoading: false,
      currentTenantId: null,
      memberships: [],
    });
  });

  const renderWithRouter = (initialEntry = "/onboarding") =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<div>Login Page</div>} />
            <Route path="/dashboard" element={<div>Dashboard Page</div>} />
            <Route path="/onboarding" element={<OnboardingPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it("redirects unauthenticated users to /login", () => {
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: false,
    });

    renderWithRouter();

    expect(screen.getByText("Login Page")).toBeInTheDocument();
  });

  it("redirects users with active organization to /dashboard", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      currentTenantId: "tenant-1",
      memberships: [
        {
          tenantId: "tenant-1",
          tenantName: "Existing Org",
          role: "owner",
        },
      ],
    });

    renderWithRouter();

    expect(screen.getByText("Dashboard Page")).toBeInTheDocument();
  });

  it("renders onboarding form for zero-tenant authenticated user", () => {
    renderWithRouter();

    expect(screen.getByText("Welcome to Pillar")).toBeInTheDocument();
    expect(
      screen.getAllByText(/newuser@example.com/).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByPlaceholderText(/Acme Construction LLC/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create organization/i }),
    ).toBeInTheDocument();
  });

  it("creates organization and redirects to /dashboard upon form submission", async () => {
    vi.mocked(authApi.createOrganization).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          tenantId: "new-tenant-id",
          tenant: {
            id: "new-tenant-id",
            name: "Apex General Contractors",
            slug: "apex-general-contractors",
          },
          tokens: {
            accessToken: "new-access-token",
            expiresIn: 900,
          },
          memberships: [
            {
              tenantId: "new-tenant-id",
              tenantName: "Apex General Contractors",
              tenantSlug: "apex-general-contractors",
              role: "owner",
            },
          ],
        },
      },
    } as unknown as Awaited<ReturnType<typeof authApi.createOrganization>>);

    renderWithRouter();

    const input = screen.getByPlaceholderText(/Acme Construction LLC/i);
    fireEvent.change(input, {
      target: { value: "Apex General Contractors" },
    });

    const submitBtn = screen.getByRole("button", {
      name: /create organization/i,
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(authApi.createOrganization).toHaveBeenCalledWith(
        "Apex General Contractors",
      );
    });

    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeInTheDocument();
    });

    const state = useAuthStore.getState();
    expect(state.currentTenantId).toBe("new-tenant-id");
    expect(state.memberships).toHaveLength(1);
    expect(state.accessToken).toBe("new-access-token");
  });
});
