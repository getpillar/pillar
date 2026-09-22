import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BookingFormDialog,
  type BookingFormDialogProps,
} from "@/features/crm/components/BookingFormDialog";

const mockCreateBooking = vi.fn();
vi.mock("@/features/crm/hooks/useCrm", () => ({
  useCreateBooking: () => ({
    mutate: mockCreateBooking,
    isPending: false,
  }),
}));

describe("BookingFormDialog", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const renderDialog = (props: Partial<BookingFormDialogProps> = {}) => {
    const defaultProps: BookingFormDialogProps = {
      leadId: "lead-789",
      isOpen: true,
      onClose: vi.fn(),
      initialAgreementValue: 500000,
      ...props,
    };

    return {
      ...render(
        <QueryClientProvider client={queryClient}>
          <BookingFormDialog {...defaultProps} />
        </QueryClientProvider>,
      ),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false", () => {
    renderDialog({ isOpen: false });
    expect(screen.queryByText("Convert to Booking")).not.toBeInTheDocument();
  });

  it("renders with pre-populated initialAgreementValue when provided", () => {
    renderDialog({ initialAgreementValue: 750000 });

    expect(screen.getByText("Convert to Booking")).toBeInTheDocument();
    expect(screen.getByLabelText(/Unit ID/i)).toBeInTheDocument();
    const agreementInput = screen.getByLabelText(/Agreement Value/i);
    expect(agreementInput).toHaveValue(750000);
    expect(
      screen.getByLabelText(/Booking Amount Received/i),
    ).toBeInTheDocument();
  });

  it("submits booking when required fields are filled", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog({ onClose, initialAgreementValue: 500000 });

    const unitInput = screen.getByLabelText(/Unit ID/i);
    const bookingAmountInput = screen.getByLabelText(
      /Booking Amount Received/i,
    );

    fireEvent.change(unitInput, { target: { value: "unit-uuid-101" } });
    fireEvent.change(bookingAmountInput, { target: { value: "50000" } });

    const confirmBtn = screen.getByRole("button", { name: /Confirm Booking/i });
    await user.click(confirmBtn);

    expect(mockCreateBooking).toHaveBeenCalledTimes(1);
    const calledData = mockCreateBooking.mock.calls[0][0];
    expect(calledData).toEqual({
      leadId: "lead-789",
      unitId: "unit-uuid-101",
      agreementValue: 500000,
      bookingAmount: 50000,
    });
  });

  it("calls onClose when Cancel button or close icon is clicked", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog({ onClose });

    const cancelBtn = screen.getByRole("button", { name: /Cancel/i });
    await user.click(cancelBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
