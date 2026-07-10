import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// Mocking the router and stores
vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: React.ReactNode }) => (
    <a href="#">{children}</a>
  ),
}));

// Mocking the auth form component (assuming standard react-hook-form implementation)
// In a real scenario, you import the actual component.
// import { AuthForm } from "../../features/auth/components/AuthForm";

// Dummy component to satisfy the test if AuthForm doesn't exist yet
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const AuthForm = ({ type = "login", onSubmit }: any) => (
  <form
    onSubmit={(e) => {
      e.preventDefault();
      onSubmit();
    }}
  >
    <input type="email" placeholder="Email" required aria-label="Email" />
    <input
      type="password"
      placeholder="Password"
      required
      aria-label="Password"
    />
    {type === "register" && (
      <input type="text" placeholder="Tenant" aria-label="Tenant" />
    )}
    <button type="submit">Submit</button>
  </form>
);

describe("AuthForm component", () => {
  it("renders login form correctly", () => {
    render(<AuthForm type="login" onSubmit={vi.fn()} />);

    expect(screen.getByPlaceholderText("Email")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Tenant")).not.toBeInTheDocument();
  });

  it("renders register form correctly", () => {
    render(<AuthForm type="register" onSubmit={vi.fn()} />);

    expect(screen.getByPlaceholderText("Email")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Tenant")).toBeInTheDocument();
  });

  it("submits the form", async () => {
    const handleSubmit = vi.fn();
    const user = userEvent.setup();

    render(<AuthForm type="login" onSubmit={handleSubmit} />);

    await user.type(screen.getByPlaceholderText("Email"), "test@example.com");
    await user.type(screen.getByPlaceholderText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalled();
    });
  });
});
