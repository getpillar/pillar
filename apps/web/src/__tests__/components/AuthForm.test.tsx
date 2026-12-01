import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LoginPage, RegisterPage, useAuthStore } from "@/features/auth";
import { authApi } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
  },
}));

describe("Authentication Forms (LoginPage & RegisterPage)", () => {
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
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      currentTenantId: null,
      memberships: [],
    });
  });

  const renderAuthRoutes = (initialEntry: "/login" | "/register") =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/dashboard" element={<div>Dashboard View</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  describe("LoginPage", () => {
    it("renders email, passphrase, forgot-password link, and submit button", () => {
      renderAuthRoutes("/login");

      expect(
        screen.getByRole("heading", { name: /enter the residence/i }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/passphrase/i)).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /forgot passphrase\?/i }),
      ).toHaveAttribute("href", "/forgot-password");
      expect(
        screen.getByRole("link", { name: /request access/i }),
      ).toHaveAttribute("href", "/register");
      expect(
        screen.getByRole("button", { name: /^enter$/i }),
      ).toBeInTheDocument();
    });

    it("shows validation errors and blocks submission when required fields are empty", async () => {
      const user = userEvent.setup();
      renderAuthRoutes("/login");

      await user.click(screen.getByRole("button", { name: /^enter$/i }));

      await waitFor(() => {
        expect(screen.getByText("Email is required")).toBeInTheDocument();
        expect(screen.getByText("Password is required")).toBeInTheDocument();
      });
      expect(authApi.login).not.toHaveBeenCalled();
    });

    it("authenticates user, updates auth store, and navigates to /dashboard on success", async () => {
      const user = userEvent.setup();
      const mockUser = {
        id: "user-1",
        email: "architect@pillar.build",
        name: "Elena Vance",
        memberships: [
          {
            tenantId: "tenant-1",
            role: "owner",
            tenant: { id: "tenant-1", name: "Vance Builders", slug: "vance" },
          },
        ],
      };

      (authApi.login as Mock).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            user: mockUser,
            tokens: { accessToken: "jwt-access-123" },
          },
        },
      });

      renderAuthRoutes("/login");

      await user.type(
        screen.getByLabelText(/email address/i),
        "architect@pillar.build",
      );
      await user.type(screen.getByLabelText(/passphrase/i), "SecurePass123!");
      await user.click(screen.getByRole("button", { name: /^enter$/i }));

      await waitFor(() => {
        expect(authApi.login).toHaveBeenCalledWith(
          "architect@pillar.build",
          "SecurePass123!",
        );
      });

      await waitFor(() => {
        expect(screen.getByText("Dashboard View")).toBeInTheDocument();
      });

      const authState = useAuthStore.getState();
      expect(authState.isAuthenticated).toBe(true);
      expect(authState.accessToken).toBe("jwt-access-123");
      expect(authState.currentTenantId).toBe("tenant-1");
      expect(authState.user?.email).toBe("architect@pillar.build");
    });

    it("displays API error message when login fails", async () => {
      const user = userEvent.setup();

      (authApi.login as Mock).mockRejectedValueOnce({
        response: {
          data: { error: { message: "Invalid email or password" } },
        },
      });

      renderAuthRoutes("/login");

      await user.type(
        screen.getByLabelText(/email address/i),
        "wrong@pillar.build",
      );
      await user.type(screen.getByLabelText(/passphrase/i), "WrongPass!");
      await user.click(screen.getByRole("button", { name: /^enter$/i }));

      await waitFor(() => {
        expect(
          screen.getByText("Invalid email or password"),
        ).toBeInTheDocument();
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe("RegisterPage", () => {
    it("renders full name, email, password, and organization fields", () => {
      renderAuthRoutes("/register");

      expect(
        screen.getByRole("heading", { name: /request access/i }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/create passphrase/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/organization/i)).toBeInTheDocument();
    });

    it("enforces minimum password length validation before calling authApi.register", async () => {
      const user = userEvent.setup();
      renderAuthRoutes("/register");

      await user.type(screen.getByLabelText(/full name/i), "James Morrison");
      await user.type(
        screen.getByLabelText(/email address/i),
        "james@morrison.com",
      );
      await user.type(screen.getByLabelText(/create passphrase/i), "short");
      await user.type(
        screen.getByLabelText(/organization/i),
        "Morrison Capital",
      );
      await user.click(screen.getByRole("button", { name: /request access/i }));

      await waitFor(() => {
        expect(screen.getByText("Minimum 8 characters")).toBeInTheDocument();
      });
      expect(authApi.register).not.toHaveBeenCalled();
    });

    it("submits registration payload, initializes auth store, and navigates to /dashboard", async () => {
      const user = userEvent.setup();
      const mockUser = {
        id: "user-2",
        email: "james@morrison.com",
        name: "James Morrison",
        memberships: [
          {
            tenantId: "tenant-99",
            role: "owner",
            tenant: {
              id: "tenant-99",
              name: "Morrison Capital",
              slug: "morrison",
            },
          },
        ],
      };

      (authApi.register as Mock).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            user: mockUser,
            tokens: { accessToken: "jwt-reg-999" },
            tenantId: "tenant-99",
          },
        },
      });

      renderAuthRoutes("/register");

      await user.type(screen.getByLabelText(/full name/i), "James Morrison");
      await user.type(
        screen.getByLabelText(/email address/i),
        "james@morrison.com",
      );
      await user.type(
        screen.getByLabelText(/create passphrase/i),
        "StrongPass123!",
      );
      await user.type(
        screen.getByLabelText(/organization/i),
        "Morrison Capital",
      );
      await user.click(screen.getByRole("button", { name: /request access/i }));

      await waitFor(() => {
        expect(authApi.register).toHaveBeenCalledWith({
          name: "James Morrison",
          email: "james@morrison.com",
          password: "StrongPass123!",
          tenantName: "Morrison Capital",
        });
      });

      await waitFor(() => {
        expect(screen.getByText("Dashboard View")).toBeInTheDocument();
      });

      const authState = useAuthStore.getState();
      expect(authState.isAuthenticated).toBe(true);
      expect(authState.currentTenantId).toBe("tenant-99");
      expect(authState.accessToken).toBe("jwt-reg-999");
    });

    it("displays fallback error banner when registration rejects without detailed message", async () => {
      const user = userEvent.setup();

      (authApi.register as Mock).mockRejectedValueOnce(
        new Error("Network error"),
      );

      renderAuthRoutes("/register");

      await user.type(screen.getByLabelText(/full name/i), "James Morrison");
      await user.type(
        screen.getByLabelText(/email address/i),
        "james@morrison.com",
      );
      await user.type(
        screen.getByLabelText(/create passphrase/i),
        "StrongPass123!",
      );
      await user.type(
        screen.getByLabelText(/organization/i),
        "Morrison Capital",
      );
      await user.click(screen.getByRole("button", { name: /request access/i }));

      await waitFor(() => {
        expect(screen.getByText("Registration failed")).toBeInTheDocument();
      });
    });
  });
});
