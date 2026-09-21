import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RequestReleaseModal } from "@/features/finance/components/RequestReleaseModal";
import type {
  RetainageRecordDTO,
  RequestRetainageReleasePayload,
} from "@pillar/shared";

describe("RequestReleaseModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockRecord: RetainageRecordDTO = {
    id: "rec-12345",
    tenantId: "tenant-1",
    projectId: "proj-1",
    subcontractorId: "sub-987654321",
    vendorId: null,
    paymentApplicationId: "payapp-123",
    grossAmount: 100000,
    retainagePercent: 10,
    retainedAmount: 10000,
    releasedAmount: 2000,
    balanceHeld: 8000,
    periodFrom: new Date().toISOString(),
    periodTo: new Date().toISOString(),
    status: "held",
    notes: null,
    createdBy: "user-1",
    releases: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const renderModal = (
    props: {
      isOpen?: boolean;
      onClose?: () => void;
      onSubmit?: (
        data: RequestRetainageReleasePayload,
      ) => Promise<unknown> | void;
      record?: RetainageRecordDTO | null;
      isSubmitting?: boolean;
    } = {},
  ) => {
    const defaultProps = {
      isOpen: true,
      onClose: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue({}),
      record: mockRecord,
      isSubmitting: false,
      ...props,
    };

    return {
      ...render(<RequestReleaseModal {...defaultProps} />),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false or record is null", () => {
    const { rerender } = renderModal({ isOpen: false });
    expect(
      screen.queryByText("Request Retainage Release"),
    ).not.toBeInTheDocument();

    rerender(
      <RequestReleaseModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        record={null}
      />,
    );
    expect(
      screen.queryByText("Request Retainage Release"),
    ).not.toBeInTheDocument();
  });

  it("renders modal header, balance held, and form fields when isOpen is true", () => {
    renderModal();

    expect(screen.getByText("Request Retainage Release")).toBeInTheDocument();
    expect(screen.getByText("$8,000.00")).toBeInTheDocument();
    expect(screen.getByLabelText(/Release Amount/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Release Reason/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Release Date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Notes & Justification/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Submit Release Request/i }),
    ).toBeInTheDocument();
  });

  it("populates the input with exact balance held when 'Full Balance' is clicked", async () => {
    const user = userEvent.setup();
    renderModal();

    const fullBalanceBtn = screen.getByRole("button", {
      name: /Full Balance/i,
    });
    await user.click(fullBalanceBtn);

    const amountInput = screen.getByLabelText(
      /Release Amount/i,
    ) as HTMLInputElement;
    expect(amountInput.value).toBe("8000.00");
  });

  it("shows validation error if release amount exceeds balance held", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const amountInput = screen.getByLabelText(/Release Amount/i);
    await user.type(amountInput, "9500");

    const submitBtn = screen.getByRole("button", {
      name: /Submit Release Request/i,
    });
    await user.click(submitBtn);

    expect(
      screen.getByText(/cannot exceed the current balance held/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows validation error if release amount is 0 or negative", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const amountInput = screen.getByLabelText(/Release Amount/i);
    await user.type(amountInput, "0");

    const submitBtn = screen.getByRole("button", {
      name: /Submit Release Request/i,
    });
    await user.click(submitBtn);

    expect(
      screen.getByText(/enter a valid release amount greater than \$0\.00/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("toggles condition checkboxes and sends them in payload upon submit", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    const onClose = vi.fn();
    renderModal({ onSubmit, onClose });

    const amountInput = screen.getByLabelText(/Release Amount/i);
    await user.type(amountInput, "4000");

    // Click Punch List Items Completed condition
    const punchListCheckbox = screen.getByRole("checkbox", {
      name: /Punch List Items Completed/i,
    });
    await user.click(punchListCheckbox);

    const submitBtn = screen.getByRole("button", {
      name: /Submit Release Request/i,
    });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          releaseAmount: 4000,
          releaseReason: "substantial_completion",
          conditions: expect.arrayContaining([
            expect.objectContaining({
              condition: "Final Lien Waiver Received",
              met: true,
            }),
            expect.objectContaining({
              condition: "Punch List Items Completed",
              met: true,
            }),
          ]),
        }),
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("displays server error message when onSubmit rejects", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue({
      response: {
        data: {
          error: {
            message: "Release request exceeds project retainage quota.",
          },
        },
      },
    });
    renderModal({ onSubmit });

    const amountInput = screen.getByLabelText(/Release Amount/i);
    await user.type(amountInput, "2000");

    const submitBtn = screen.getByRole("button", {
      name: /Submit Release Request/i,
    });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText("Release request exceeds project retainage quota."),
      ).toBeInTheDocument();
    });
  });
});
