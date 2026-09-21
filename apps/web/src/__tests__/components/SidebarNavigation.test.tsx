import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { SidebarContent } from "@/components/layouts/Sidebar";
import { navGroups } from "@/lib/navigation";

describe("SidebarNavigation", () => {
  const mockUser = {
    name: "Alex Builder",
    email: "alex@pillar.build",
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  const renderSidebar = (isCollapsed = false) => {
    return render(
      <MemoryRouter>
        <SidebarContent
          user={mockUser}
          onLogout={vi.fn()}
          isCollapsed={isCollapsed}
          onToggleCollapse={vi.fn()}
        />
      </MemoryRouter>,
    );
  };

  it("defines Compliance & Safety group in navGroups with all required routes", () => {
    const complianceGroup = navGroups.find((g) => g.id === "compliance");
    expect(complianceGroup).toBeDefined();
    expect(complianceGroup?.label).toBe("Compliance & Safety");

    const paths = complianceGroup?.items.map((i) => i.to);
    expect(paths).toContain("/compliance");
    expect(paths).toContain("/worker-certifications");
    expect(paths).toContain("/insurance-certificates");
    expect(paths).toContain("/safety-intelligence");
    expect(paths).toContain("/audit-logs");
  });

  it("renders all six navigation groups in the expanded sidebar", () => {
    renderSidebar();

    expect(screen.getByText("Operations")).toBeInTheDocument();
    expect(screen.getByText("Sales & CRM")).toBeInTheDocument();
    expect(screen.getByText("Supply Chain")).toBeInTheDocument();
    expect(screen.getByText("Assets & Finance")).toBeInTheDocument();
    expect(screen.getByText("Compliance & Safety")).toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();
  });

  it("renders all 11 items in the Operations group", () => {
    renderSidebar();

    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText("Projects")).toBeInTheDocument();
    expect(screen.getByText("Tasks & WBS")).toBeInTheDocument();
    expect(screen.getByText("Properties")).toBeInTheDocument();
    expect(screen.getByText("BIM Viewer")).toBeInTheDocument();
    expect(screen.getByText("PillarAI Feed")).toBeInTheDocument();
    expect(screen.getByText("Daily Reports")).toBeInTheDocument();
    expect(screen.getByText("Owner Reports")).toBeInTheDocument();
    expect(screen.getByText("Safety Alerts")).toBeInTheDocument();
    expect(screen.getByText("Activity Logs")).toBeInTheDocument();
    expect(screen.getByText("Notifications")).toBeInTheDocument();
  });

  it("expands Compliance & Safety group and displays all compliance links without clipping", async () => {
    const user = userEvent.setup();
    renderSidebar();

    // Click to expand Compliance & Safety
    const complianceBtn = screen.getByRole("button", {
      name: /Compliance & Safety/i,
    });
    await user.click(complianceBtn);

    // Verify compliance items are visible
    expect(screen.getByText("Compliance Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Worker Certifications")).toBeInTheDocument();
    expect(screen.getByText("Insurance Certificates")).toBeInTheDocument();
    expect(screen.getByText("Safety Intelligence")).toBeInTheDocument();
    expect(screen.getByText("Audit Logs")).toBeInTheDocument();

    // Verify accordion container has max-h-[1000px] class
    const complianceLinks = screen.getByRole("link", {
      name: /Compliance Dashboard/i,
    });
    const accordionContainer = complianceLinks.parentElement;
    expect(accordionContainer?.className).toContain("max-h-[1000px]");
    expect(accordionContainer?.className).not.toContain("max-h-[320px]");
  });

  it("persists expanded state to localStorage when toggling groups", async () => {
    const user = userEvent.setup();
    renderSidebar();

    const complianceBtn = screen.getByRole("button", {
      name: /Compliance & Safety/i,
    });
    await user.click(complianceBtn);

    const saved = JSON.parse(
      localStorage.getItem("sidebar-expanded-groups") || "{}",
    );
    expect(saved.compliance).toBe(true);
  });

  it("renders collapsed icons with tooltips when isCollapsed is true", () => {
    renderSidebar(true);

    expect(screen.getByTitle("Compliance Dashboard")).toBeInTheDocument();
    expect(screen.getByTitle("Worker Certifications")).toBeInTheDocument();
    expect(screen.getByTitle("Insurance Certificates")).toBeInTheDocument();
    expect(screen.getByTitle("Safety Intelligence")).toBeInTheDocument();
    expect(screen.getByTitle("Audit Logs")).toBeInTheDocument();
    expect(screen.getByTitle("Daily Reports")).toBeInTheDocument();
  });
});
