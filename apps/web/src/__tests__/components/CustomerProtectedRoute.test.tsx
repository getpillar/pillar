import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { CustomerProtectedRoute } from "@/features/portals/customer/components/CustomerProtectedRoute";
import { useCustomerAuthStore } from "@/features/portals/customer/stores/customerAuth.store";

describe("CustomerProtectedRoute", () => {
  beforeEach(() => {
    useCustomerAuthStore.setState({
      customer: null,
      token: null,
      tenantId: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  const createMockJwt = (expDeltaSeconds: number): string => {
    const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const body = btoa(
      JSON.stringify({
        sub: "cust-1",
        tenantId: "tenant-123",
        type: "customer",
        exp: Math.floor(Date.now() / 1000) + expDeltaSeconds,
      }),
    );
    return `${header}.${body}.sig`;
  };

  const renderWithRouter = (initialEntry = "/customer") =>
    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/customer/login"
            element={<div>Customer Login View</div>}
          />
          <Route
            path="/customer"
            element={
              <CustomerProtectedRoute>
                <div>Guarded Customer Dashboard Content</div>
              </CustomerProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

  it("renders loading spinner when customer auth is loading", () => {
    useCustomerAuthStore.setState({ isLoading: true });
    renderWithRouter();

    expect(
      screen.queryByText("Guarded Customer Dashboard Content"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Customer Login View")).not.toBeInTheDocument();
  });

  it("redirects unauthenticated users to /customer/login", () => {
    useCustomerAuthStore.setState({
      isAuthenticated: false,
      isLoading: false,
      token: null,
    });
    renderWithRouter();

    expect(screen.getByText("Customer Login View")).toBeInTheDocument();
    expect(
      screen.queryByText("Guarded Customer Dashboard Content"),
    ).not.toBeInTheDocument();
  });

  it("redirects and logs out when customer token is expired", () => {
    const expiredToken = createMockJwt(-3600);
    const logoutSpy = vi.spyOn(useCustomerAuthStore.getState(), "logout");

    useCustomerAuthStore.setState({
      isAuthenticated: true,
      isLoading: false,
      token: expiredToken,
      customer: {
        id: "c-1",
        email: "c@example.com",
        firstName: "Cust",
        lastName: "Omer",
      },
    });

    renderWithRouter();

    expect(screen.getByText("Customer Login View")).toBeInTheDocument();
    expect(
      screen.queryByText("Guarded Customer Dashboard Content"),
    ).not.toBeInTheDocument();
    expect(logoutSpy).toHaveBeenCalled();
  });

  it("renders protected child content when customer is authenticated with valid token", () => {
    const validToken = createMockJwt(3600);

    useCustomerAuthStore.setState({
      isAuthenticated: true,
      isLoading: false,
      token: validToken,
      tenantId: "tenant-123",
      customer: {
        id: "c-1",
        email: "c@example.com",
        firstName: "Cust",
        lastName: "Omer",
      },
    });

    renderWithRouter();

    expect(
      screen.getByText("Guarded Customer Dashboard Content"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Customer Login View")).not.toBeInTheDocument();
  });
});
