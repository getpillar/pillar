import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { LeadDetailPage } from "@/features/crm/pages/LeadDetailPage";
import { crmApi } from "@/lib/api/crm.api";

vi.mock("@/lib/api/crm.api", () => ({
  crmApi: {
    getLead: vi.fn(),
    createActivity: vi.fn(),
    createBooking: vi.fn(),
  },
}));

describe("LeadDetailPage", () => {
  let queryClient: QueryClient;

  const mockLeadData = {
    id: "lead-456",
    tenantId: "tenant-1",
    name: "Aria Montgomery",
    email: "aria@example.com",
    phone: "+1-555-8989",
    source: "website",
    status: "qualified",
    score: 85,
    interestedUnitType: "2BHK Luxury Flat",
    budget: 650000,
    createdAt: new Date().toISOString(),
    activities: [
      {
        id: "act-1",
        type: "call",
        summary: "Initial discovery call conducted.",
        createdAt: new Date().toISOString(),
        createdBy: {
          firstName: "John",
          lastName: "Doe",
        },
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    vi.mocked(crmApi.getLead).mockResolvedValue({
      data: mockLeadData,
    } as unknown as Awaited<ReturnType<typeof crmApi.getLead>>);
  });

  const renderPage = (leadId = "lead-456") => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/crm/leads/${leadId}`]}>
          <Routes>
            <Route path="/crm/leads/:leadId" element={<LeadDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("renders lead details and existing activity timeline", async () => {
    renderPage();

    expect(screen.getByText(/Loading Lead.../i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Aria Montgomery")).toBeInTheDocument();
    });

    expect(screen.getByText("+1-555-8989")).toBeInTheDocument();
    expect(screen.getByText("aria@example.com")).toBeInTheDocument();
    expect(screen.getByText("2BHK Luxury Flat")).toBeInTheDocument();
    expect(screen.getByText(/650,000/)).toBeInTheDocument();
    expect(
      screen.getByText("Initial discovery call conducted."),
    ).toBeInTheDocument();
  });

  it("opens LogActivityModal when Log Activity button is clicked", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Aria Montgomery")).toBeInTheDocument();
    });

    const logActivityBtn = screen.getByRole("button", {
      name: /Log Activity/i,
    });
    await user.click(logActivityBtn);

    expect(screen.getByText("Customer Touchpoint")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Log Lead Activity/i }),
    ).toBeInTheDocument();
  });

  it("opens BookingFormDialog when Convert to Booking is clicked with budget pre-populated", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Aria Montgomery")).toBeInTheDocument();
    });

    const convertBtn = screen.getByRole("button", {
      name: /Convert to Booking/i,
    });
    await user.click(convertBtn);

    expect(
      screen.getByRole("heading", { name: /Convert to Booking/i }),
    ).toBeInTheDocument();
    const agreementInput = screen.getByLabelText(/Agreement Value/i);
    expect(agreementInput).toHaveValue(650000);
  });
});
