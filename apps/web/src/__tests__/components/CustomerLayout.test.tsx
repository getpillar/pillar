import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { CustomerLayout } from "@/features/portals/customer/layouts/CustomerLayout";
import { useCustomerAuthStore } from "@/features/portals/customer/stores/customerAuth.store";

describe("CustomerLayout", () => {
  beforeEach(() => {
    useCustomerAuthStore.setState({
      customer: {
        id: "cust-1",
        email: "sarah.connor@example.com",
        firstName: "Sarah",
        lastName: "Connor",
      },
      token: "mock-valid-token",
      tenantId: "tenant-100",
      isAuthenticated: true,
      isLoading: false,
    });
  });

  const renderLayout = () =>
    render(
      <MemoryRouter initialEntries={["/customer"]}>
        <Routes>
          <Route path="/customer" element={<CustomerLayout />}>
            <Route index element={<div>Dashboard Child View</div>} />
          </Route>
          <Route
            path="/customer/login"
            element={<div>Customer Login View</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

  it("renders portal brand title and navigation links", () => {
    renderLayout();

    expect(screen.getByText("Pillar")).toBeInTheDocument();
    expect(screen.getByText("Customer Portal")).toBeInTheDocument();

    // Navigation links (both desktop and mobile)
    expect(screen.getAllByText("Dashboard").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Timeline").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Warranty").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Support").length).toBeGreaterThanOrEqual(1);

    // Outlet content
    expect(screen.getByText("Dashboard Child View")).toBeInTheDocument();
  });

  it("displays authenticated customer name and email", () => {
    renderLayout();

    expect(screen.getByText("Sarah Connor")).toBeInTheDocument();
    expect(screen.getByText("sarah.connor@example.com")).toBeInTheDocument();
  });

  it("calls logout and redirects to /customer/login when logout button is clicked", async () => {
    const user = userEvent.setup();
    const logoutSpy = vi.spyOn(useCustomerAuthStore.getState(), "logout");

    renderLayout();

    const logoutButton = screen.getByRole("button", { name: /log out/i });
    expect(logoutButton).toBeInTheDocument();

    await user.click(logoutButton);

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Customer Login View")).toBeInTheDocument();
    expect(screen.queryByText("Dashboard Child View")).not.toBeInTheDocument();
  });
});
