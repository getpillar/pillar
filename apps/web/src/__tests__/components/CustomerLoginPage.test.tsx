import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { CustomerLoginPage } from "@/features/portals/customer/pages/CustomerLoginPage";
import { useCustomerAuthStore } from "@/features/portals/customer/stores/customerAuth.store";
import { customerAuthApi } from "@/lib/api/portals.api";

vi.mock("@/lib/api/portals.api", () => ({
  customerAuthApi: {
    login: vi.fn(),
  },
}));

describe("CustomerLoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCustomerAuthStore.setState({
      customer: null,
      token: null,
      tenantId: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  const renderLoginPage = (initialEntry = "/customer/login") =>
    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/customer/login" element={<CustomerLoginPage />} />
          <Route
            path="/customer"
            element={<div>Customer Dashboard Page</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

  it("renders form fields and submit button", () => {
    renderLoginPage();

    expect(
      screen.getByRole("heading", { name: "Customer Portal" }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/organization \/ tenant id/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /sign in to portal/i }),
    ).toBeInTheDocument();
  });

  it("pre-populates tenant ID from query parameter", () => {
    renderLoginPage("/customer/login?tenantId=acme-properties");

    const tenantInput = screen.getByLabelText(
      /organization \/ tenant id/i,
    ) as HTMLInputElement;
    expect(tenantInput.value).toBe("acme-properties");
  });

  it("authenticates customer and navigates to /customer on successful submission", async () => {
    const user = userEvent.setup();

    (customerAuthApi.login as Mock).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          token: "valid-customer-jwt-token",
          customer: {
            id: "cust-1",
            email: "client@example.com",
            firstName: "Client",
            lastName: "One",
          },
        },
      },
    });

    renderLoginPage();

    await user.type(
      screen.getByLabelText(/organization \/ tenant id/i),
      "tenant-alpha",
    );
    await user.type(
      screen.getByLabelText(/email address/i),
      "client@example.com",
    );
    await user.type(screen.getByLabelText(/password/i), "Secret123!");
    await user.click(
      screen.getByRole("button", { name: /sign in to portal/i }),
    );

    await waitFor(() => {
      expect(customerAuthApi.login).toHaveBeenCalledWith({
        tenantId: "tenant-alpha",
        email: "client@example.com",
        password: "Secret123!",
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Customer Dashboard Page")).toBeInTheDocument();
    });

    const authState = useCustomerAuthStore.getState();
    expect(authState.isAuthenticated).toBe(true);
    expect(authState.token).toBe("valid-customer-jwt-token");
    expect(authState.tenantId).toBe("tenant-alpha");
    expect(authState.customer?.firstName).toBe("Client");
  });

  it("displays error banner when authentication fails", async () => {
    const user = userEvent.setup();

    (customerAuthApi.login as Mock).mockRejectedValueOnce({
      response: {
        data: {
          error: {
            message: "Invalid email or password",
          },
        },
      },
    });

    renderLoginPage();

    await user.type(
      screen.getByLabelText(/organization \/ tenant id/i),
      "tenant-beta",
    );
    await user.type(
      screen.getByLabelText(/email address/i),
      "wrong@example.com",
    );
    await user.type(screen.getByLabelText(/password/i), "WrongPass!");
    await user.click(
      screen.getByRole("button", { name: /sign in to portal/i }),
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Invalid email or password",
      );
    });

    expect(
      screen.queryByText("Customer Dashboard Page"),
    ).not.toBeInTheDocument();
    expect(useCustomerAuthStore.getState().isAuthenticated).toBe(false);
  });
});
