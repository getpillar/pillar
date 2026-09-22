import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  LogActivityModal,
  type LogActivityModalProps,
} from "@/features/crm/components/LogActivityModal";
import type { CreateLeadActivityInput } from "@pillar/shared";

describe("LogActivityModal", () => {
  const renderModal = (props: Partial<LogActivityModalProps> = {}) => {
    const defaultProps: LogActivityModalProps = {
      leadId: "lead-123",
      isOpen: true,
      onClose: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue({}),
      isSubmitting: false,
      ...props,
    };

    return {
      ...render(<LogActivityModal {...defaultProps} />),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false", () => {
    renderModal({ isOpen: false });
    expect(screen.queryByText("Log Lead Activity")).not.toBeInTheDocument();
  });

  it("renders modal header, interaction type dropdown, summary textarea, and action buttons when isOpen is true", () => {
    renderModal({ isOpen: true });

    expect(screen.getByText("Log Lead Activity")).toBeInTheDocument();
    expect(screen.getByText("Customer Touchpoint")).toBeInTheDocument();
    expect(screen.getByLabelText(/Interaction Type/i)).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Activity Details & Outcomes/i),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: /Log Activity/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancel/i })).toBeInTheDocument();
  });

  it("validates that activity summary is required", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const submitBtn = screen.getByRole("button", { name: /Log Activity/i });
    await user.click(submitBtn);

    expect(
      await screen.findByText(/Activity summary is required/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits valid activity data with default type 'call'", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    renderModal({ onSubmit });

    const summaryInput = screen.getByLabelText(/Activity Details & Outcomes/i);
    fireEvent.change(summaryInput, {
      target: {
        value: "Followed up regarding floor plans and pricing options.",
      },
    });

    const submitBtn = screen.getByRole("button", { name: /Log Activity/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    const calledPayload: CreateLeadActivityInput = onSubmit.mock.calls[0][0];
    expect(calledPayload).toEqual({
      type: "call",
      summary: "Followed up regarding floor plans and pricing options.",
    });
  });

  it("allows selecting different activity type and submits payload", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    renderModal({ onSubmit });

    const typeSelect = screen.getByLabelText(/Interaction Type/i);
    const summaryInput = screen.getByLabelText(/Activity Details & Outcomes/i);

    fireEvent.change(typeSelect, { target: { value: "site_visit" } });
    fireEvent.change(summaryInput, {
      target: { value: "Accompanied prospective buyer through Model Unit 4B." },
    });

    const submitBtn = screen.getByRole("button", { name: /Log Activity/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    const calledPayload: CreateLeadActivityInput = onSubmit.mock.calls[0][0];
    expect(calledPayload).toEqual({
      type: "site_visit",
      summary: "Accompanied prospective buyer through Model Unit 4B.",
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

  it("disables submit and cancel buttons and displays loading indicator when isSubmitting is true", () => {
    renderModal({ isSubmitting: true });

    const submitBtn = screen.getByRole("button", { name: /Saving.../i });
    const cancelBtn = screen.getByRole("button", { name: /Cancel/i });

    expect(submitBtn).toBeDisabled();
    expect(cancelBtn).toBeDisabled();
  });
});
