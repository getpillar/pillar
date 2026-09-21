import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CreateCheckRunModal } from "@/features/finance/components/CreateCheckRunModal";
import type { PendingPayable } from "@pillar/shared";

describe("CreateCheckRunModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockPayables: PendingPayable[] = [
    {
      id: "pay-1",
      sourceType: "per_diem",
      sourceId: "pd-101",
      payeeType: "worker",
      payeeId: "w-1",
      payeeName: "John Doe",
      amount: 450,
      description: "Per Diem: Week 12",
      dueDate: new Date().toISOString(),
    },
    {
      id: "pay-2",
      sourceType: "retainage_release",
      sourceId: "rr-202",
      payeeType: "subcontractor",
      payeeId: "sub-2",
      payeeName: "Apex Plumbing",
      amount: 12500,
      description: "Retainage Release Milestone 3",
      dueDate: new Date().toISOString(),
    },
  ];

  const renderModal = (
    props: {
      isOpen?: boolean;
      onClose?: () => void;
      onSubmit?: (params: {
        title: string;
        runDate: string;
        paymentMethod: "check" | "ach" | "wire_transfer";
        bankAccount?: string;
        notes?: string;
        selectedPayables: PendingPayable[];
      }) => Promise<unknown> | void;
      pendingPayables?: PendingPayable[];
      initialSelectedPayableIds?: string[];
      isSubmitting?: boolean;
      hasActiveDraft?: boolean;
      activeDraftRunNumber?: string;
    } = {},
  ) => {
    const defaultProps = {
      isOpen: true,
      onClose: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue({}),
      pendingPayables: mockPayables,
      initialSelectedPayableIds: ["pd-101", "rr-202"],
      isSubmitting: false,
      hasActiveDraft: false,
      ...props,
    };

    return {
      ...render(<CreateCheckRunModal {...defaultProps} />),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false", () => {
    renderModal({ isOpen: false });
    expect(screen.queryByText("New AP Check Run")).not.toBeInTheDocument();
  });

  it("renders modal header, fields, and pending payables when isOpen is true", () => {
    renderModal();

    expect(screen.getByText("New AP Check Run")).toBeInTheDocument();
    expect(screen.getByLabelText(/Run Title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Scheduled Run Date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Disbursement Method/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Notes & Memo/i)).toBeInTheDocument();

    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("Apex Plumbing")).toBeInTheDocument();
    expect(screen.getByText("$450.00")).toBeInTheDocument();
    expect(screen.getByText("$12,500.00")).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: /Create Check Run/i }),
    ).toBeInTheDocument();
  });

  it("allows toggling payable checkboxes and updates total amount", async () => {
    const user = userEvent.setup();
    renderModal();

    // Initially both items are selected ($12,950 total)
    expect(screen.getAllByText("$12,950.00").length).toBeGreaterThan(0);

    // Toggle John Doe off
    const johnDoeBtn = screen.getByRole("checkbox", {
      name: /John Doe/i,
    });
    await user.click(johnDoeBtn);

    // Total should now be $12,500
    expect(screen.getAllByText("$12,500.00").length).toBeGreaterThan(0);
  });

  it("handles Select All and Deselect All buttons", async () => {
    const user = userEvent.setup();
    renderModal({ initialSelectedPayableIds: [] });

    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);

    // Click Select All
    const selectAllBtn = screen.getByRole("button", { name: /^Select All$/i });
    await user.click(selectAllBtn);
    expect(screen.getAllByText("$12,950.00").length).toBeGreaterThan(0);

    // Click Deselect All
    const deselectAllBtn = screen.getByRole("button", {
      name: /^Deselect All$/i,
    });
    await user.click(deselectAllBtn);
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
  });

  it("displays warning banner and disables submit when hasActiveDraft is true", () => {
    renderModal({
      hasActiveDraft: true,
      activeDraftRunNumber: "CR-2026-003",
    });

    expect(
      screen.getByText(/Active Draft In Progress \(CR-2026-003\)/i),
    ).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: /Create Check Run/i });
    expect(submitBtn).toBeDisabled();
  });

  it("validates that title is required", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const titleInput = screen.getByLabelText(/Run Title/i);
    await user.clear(titleInput);

    const submitBtn = screen.getByRole("button", { name: /Create Check Run/i });
    await user.click(submitBtn);

    expect(
      screen.getByText("Please enter a title for the check run."),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits form with valid data and all selected payables", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    const onClose = vi.fn();
    renderModal({ onSubmit, onClose });

    const titleInput = screen.getByLabelText(/Run Title/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Subcontractor March Run");

    const submitBtn = screen.getByRole("button", { name: /Create Check Run/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Subcontractor March Run",
          paymentMethod: "check",
          selectedPayables: expect.arrayContaining([
            expect.objectContaining({ sourceId: "pd-101" }),
            expect.objectContaining({ sourceId: "rr-202" }),
          ]),
        }),
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("displays server error banner if onSubmit rejects", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue({
      response: {
        data: {
          error: {
            message: "A bank account is required for electronic disbursements.",
          },
        },
      },
    });
    renderModal({ onSubmit });

    const submitBtn = screen.getByRole("button", { name: /Create Check Run/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText(
          "A bank account is required for electronic disbursements.",
        ),
      ).toBeInTheDocument();
    });
  });
});
