import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  waitFor,
  fireEvent,
  act,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TenantSwitcher } from "@/components/ui/TenantSwitcher";
import { useAuthStore } from "@/features/auth";

describe("TenantSwitcher component", () => {
  const mockSwitchTenant = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      currentTenantId: "tenant-1",
      memberships: [
        {
          tenantId: "tenant-1",
          tenantName: "Apex Builders",
          tenantSlug: "apex-builders",
          role: "owner",
        },
        {
          tenantId: "tenant-2",
          tenantName: "Horizon Development",
          tenantSlug: "horizon-dev",
          role: "admin",
        },
      ],
      switchTenant: mockSwitchTenant,
    });
  });

  it("renders trigger button with aria-label='Switch tenant' and current tenant name", () => {
    render(<TenantSwitcher />);

    const trigger = screen.getByRole("button", { name: /switch tenant/i });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveTextContent("Apex Builders");
  });

  it("opens dropdown and displays all available organizations on click", async () => {
    const user = userEvent.setup();
    render(<TenantSwitcher />);

    const trigger = screen.getByRole("button", { name: /switch tenant/i });
    await user.click(trigger);

    await waitFor(() => {
      expect(
        screen.getAllByText("Apex Builders").length,
      ).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("Horizon Development")).toBeInTheDocument();
      expect(screen.getByText("Organizations")).toBeInTheDocument();
    });
  });

  it("calls switchTenant when an inactive organization is selected", async () => {
    const user = userEvent.setup();
    render(<TenantSwitcher />);

    const trigger = screen.getByRole("button", { name: /switch tenant/i });
    await user.click(trigger);

    await waitFor(() => {
      expect(screen.getByText("Horizon Development")).toBeInTheDocument();
    });

    const targetOrg = screen.getByText("Horizon Development");
    await act(async () => {
      fireEvent.click(targetOrg);
    });

    expect(mockSwitchTenant).toHaveBeenCalledWith("tenant-2");
  });

  it("does not call switchTenant when already active organization is clicked", async () => {
    const user = userEvent.setup();
    render(<TenantSwitcher />);

    const trigger = screen.getByRole("button", { name: /switch tenant/i });
    await user.click(trigger);

    await waitFor(() => {
      expect(
        screen.getAllByText("Apex Builders").length,
      ).toBeGreaterThanOrEqual(2);
    });

    const activeOrg = screen.getAllByText("Apex Builders")[1]; // dropdown item
    await act(async () => {
      fireEvent.click(activeOrg);
    });

    expect(mockSwitchTenant).not.toHaveBeenCalled();
  });
});
