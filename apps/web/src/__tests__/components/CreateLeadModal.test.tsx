import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  CreateLeadModal,
  type CreateLeadModalProps,
} from "@/features/crm/components/CreateLeadModal";
import type { CreateLeadInput } from "@pillar/shared";

vi.mock("@/lib/api", () => ({
  projectsApi: {
    list: vi.fn().mockResolvedValue({
      data: {
        data: {
          items: [
            {
              id: "proj-101",
              name: "Skyline Residential Towers",
              code: "SRT-01",
            },
            { id: "proj-102", name: "Seaside Villas", code: "SSV-02" },
          ],
        },
      },
    }),
  },
}));

describe("CreateLeadModal", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const renderModal = (props: Partial<CreateLeadModalProps> = {}) => {
    const defaultProps: CreateLeadModalProps = {
      isOpen: true,
      onClose: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue({}),
      isSubmitting: false,
      ...props,
    };

    return {
      ...render(
        <QueryClientProvider client={queryClient}>
          <CreateLeadModal {...defaultProps} />
        </QueryClientProvider>,
      ),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false", () => {
    renderModal({ isOpen: false });
    expect(screen.queryByText("Add New Lead")).not.toBeInTheDocument();
  });

  it("renders modal header, form inputs, and buttons when isOpen is true", async () => {
    renderModal({ isOpen: true });

    expect(screen.getByText("Add New Lead")).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Phone Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Lead Source/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Pipeline Status/i)).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Target Project \/ Development/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Interested Unit Type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Estimated Budget/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Requirements & Notes/i)).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: /Create Lead/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancel/i })).toBeInTheDocument();

    // Verify projects loaded in dropdown
    await waitFor(() => {
      expect(
        screen.getByRole("option", {
          name: /\[SRT-01\] Skyline Residential Towers/i,
        }),
      ).toBeInTheDocument();
    });
  });

  it("validates that Full Name is required", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const submitBtn = screen.getByRole("button", { name: /Create Lead/i });
    await user.click(submitBtn);

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("validates email format if entered", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const nameInput = screen.getByLabelText(/Full Name/i);
    const emailInput = screen.getByLabelText(/Email Address/i);

    fireEvent.change(nameInput, { target: { value: "Eleanor Vance" } });
    fireEvent.change(emailInput, { target: { value: "invalid-email-format" } });

    const submitBtn = screen.getByRole("button", { name: /Create Lead/i });
    await user.click(submitBtn);

    expect(
      await screen.findByText(/Please enter a valid email address/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("validates phone length if entered", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const nameInput = screen.getByLabelText(/Full Name/i);
    const phoneInput = screen.getByLabelText(/Phone Number/i);

    fireEvent.change(nameInput, { target: { value: "Eleanor Vance" } });
    fireEvent.change(phoneInput, { target: { value: "123" } });

    const submitBtn = screen.getByRole("button", { name: /Create Lead/i });
    await user.click(submitBtn);

    expect(
      await screen.findByText(/Phone number must be at least 5 digits/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("validates budget is positive if entered", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const nameInput = screen.getByLabelText(/Full Name/i);
    const budgetInput = screen.getByLabelText(/Estimated Budget/i);

    fireEvent.change(nameInput, { target: { value: "Eleanor Vance" } });
    fireEvent.change(budgetInput, { target: { value: "-500" } });

    const submitBtn = screen.getByRole("button", { name: /Create Lead/i });
    await user.click(submitBtn);

    expect(
      await screen.findByText(/Budget must be a positive number/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits valid lead data with project and classification", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    renderModal({ onSubmit });

    // Wait for projects dropdown
    await waitFor(() => {
      expect(
        screen.getByRole("option", {
          name: /\[SRT-01\] Skyline Residential Towers/i,
        }),
      ).toBeInTheDocument();
    });

    const nameInput = screen.getByLabelText(/Full Name/i);
    const emailInput = screen.getByLabelText(/Email Address/i);
    const phoneInput = screen.getByLabelText(/Phone Number/i);
    const sourceSelect = screen.getByLabelText(/Lead Source/i);
    const statusSelect = screen.getByLabelText(/Pipeline Status/i);
    const projectSelect = screen.getByLabelText(
      /Target Project \/ Development/i,
    );
    const unitTypeInput = screen.getByLabelText(/Interested Unit Type/i);
    const budgetInput = screen.getByLabelText(/Estimated Budget/i);
    const notesInput = screen.getByLabelText(/Requirements & Notes/i);

    fireEvent.change(nameInput, { target: { value: "Eleanor Vance" } });
    fireEvent.change(emailInput, {
      target: { value: "eleanor@hillhouse.com" },
    });
    fireEvent.change(phoneInput, { target: { value: "+1-555-0199" } });
    fireEvent.change(sourceSelect, { target: { value: "referral" } });
    fireEvent.change(statusSelect, { target: { value: "qualified" } });
    fireEvent.change(projectSelect, { target: { value: "proj-101" } });
    fireEvent.change(unitTypeInput, { target: { value: "3BHK Penthouse" } });
    fireEvent.change(budgetInput, { target: { value: "850000" } });
    fireEvent.change(notesInput, {
      target: { value: "Pre-approved mortgage from Chase." },
    });

    const submitBtn = screen.getByRole("button", { name: /Create Lead/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    const calledPayload: CreateLeadInput = onSubmit.mock.calls[0][0];
    expect(calledPayload).toEqual({
      name: "Eleanor Vance",
      email: "eleanor@hillhouse.com",
      phone: "+1-555-0199",
      source: "referral",
      status: "qualified",
      projectId: "proj-101",
      interestedUnitType: "3BHK Penthouse",
      budget: 850000,
      notes: "Pre-approved mortgage from Chase.",
    });
  });

  it("calls onClose when Cancel button or close icon is clicked", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal({ onClose });

    const cancelBtn = screen.getByRole("button", { name: /Cancel/i });
    await user.click(cancelBtn);
    expect(onClose).toHaveBeenCalledTimes(1);

    const closeIcon = screen.getByLabelText("Close modal");
    await user.click(closeIcon);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("disables submit and cancel buttons when isSubmitting is true", () => {
    renderModal({ isSubmitting: true });

    const submitBtn = screen.getByRole("button", { name: /Saving.../i });
    const cancelBtn = screen.getByRole("button", { name: /Cancel/i });

    expect(submitBtn).toBeDisabled();
    expect(cancelBtn).toBeDisabled();
  });
});
