import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ProtectedRouteWrapper } from "@/routes/protected.routes";
import { useAuthStore } from "@/features/auth";

describe("ProtectedRouteWrapper Component", () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      currentTenantId: null,
      memberships: [],
    });
  });

  const renderWithRouter = (initialEntry = "/dashboard") =>
    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route path="/onboarding" element={<div>Onboarding Page</div>} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRouteWrapper>
                <div>Protected Dashboard Content</div>
              </ProtectedRouteWrapper>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

  it("renders loading spinner when auth is loading", () => {
    useAuthStore.setState({ isLoading: true });
    renderWithRouter();

    expect(
      screen.queryByText("Protected Dashboard Content"),
    ).not.toBeInTheDocument();
  });

  it("redirects unauthenticated users to /login", () => {
    useAuthStore.setState({
      isAuthenticated: false,
      isLoading: false,
    });
    renderWithRouter();

    expect(screen.getByText("Login Page")).toBeInTheDocument();
    expect(
      screen.queryByText("Protected Dashboard Content"),
    ).not.toBeInTheDocument();
  });

  it("redirects authenticated user with null tenantId / 0 memberships to /onboarding (UX-01)", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      isLoading: false,
      currentTenantId: null,
      memberships: [],
    });
    renderWithRouter();

    expect(screen.getByText("Onboarding Page")).toBeInTheDocument();
    expect(
      screen.queryByText("Protected Dashboard Content"),
    ).not.toBeInTheDocument();
  });

  it("renders protected child content when user is authenticated with active tenantId and memberships", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      isLoading: false,
      currentTenantId: "tenant-123",
      memberships: [
        {
          tenantId: "tenant-123",
          tenantName: "Acme Builders",
          role: "owner",
        },
      ],
    });
    renderWithRouter();

    expect(screen.getByText("Protected Dashboard Content")).toBeInTheDocument();
    expect(screen.queryByText("Onboarding Page")).not.toBeInTheDocument();
    expect(screen.queryByText("Login Page")).not.toBeInTheDocument();
  });
});
