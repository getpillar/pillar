import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  CreateRfiModal,
  type CreateRfiFormData,
} from "@/features/rfis/components/CreateRfiModal";

describe("CreateRfiModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderModal = (
    props: {
      isOpen?: boolean;
      onClose?: () => void;
      onSubmit?: (data: CreateRfiFormData) => Promise<unknown>;
      projectId?: string;
      isSubmitting?: boolean;
    } = {},
  ) => {
    const defaultProps = {
      isOpen: true,
      onClose: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue({}),
      projectId: "proj-12345",
      isSubmitting: false,
      ...props,
    };

    return {
      ...render(<CreateRfiModal {...defaultProps} />),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false", () => {
    renderModal({ isOpen: false });
    expect(
      screen.queryByText("Create Request for Information (RFI)"),
    ).not.toBeInTheDocument();
  });

  it("renders modal header and form inputs when isOpen is true", () => {
    renderModal({ isOpen: true });
    expect(
      screen.getByText("Create Request for Information (RFI)"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Subject \/ Title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Question \/ Details/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Date Required/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Submit RFI/i }),
    ).toBeInTheDocument();
  });

  it("validates that subject and question are required", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const submitBtn = screen.getByRole("button", { name: /Submit RFI/i });
    await user.click(submitBtn);

    // Subject is required
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits form with valid data and invokes onSubmit", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    const onClose = vi.fn();
    renderModal({ onSubmit, onClose });

    const subjectInput = screen.getByLabelText(/Subject \/ Title/i);
    const questionInput = screen.getByLabelText(/Question \/ Details/i);

    await user.type(subjectInput, "Foundation rebar spacing question");
    await user.type(
      questionInput,
      "Need clarification on rebar spacing at grid C-3.",
    );

    const submitBtn = screen.getByRole("button", { name: /Submit RFI/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: "proj-12345",
          subject: "Foundation rebar spacing question",
          question: "Need clarification on rebar spacing at grid C-3.",
          priority: "normal",
          ballInCourt: "architect",
        }),
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("toggles cost and schedule impact inputs and sends them in payload", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    renderModal({ onSubmit });

    await user.type(
      screen.getByLabelText(/Subject \/ Title/i),
      "Structural change",
    );
    await user.type(
      screen.getByLabelText(/Question \/ Details/i),
      "Will this alter steel tonnage?",
    );

    const costCheckbox = screen.getByLabelText(/Cost Impact/i);
    const scheduleCheckbox = screen.getByLabelText(/Schedule Impact/i);

    await user.click(costCheckbox);
    await user.click(scheduleCheckbox);

    const costAmountInput = screen.getByLabelText(/Estimated Cost Amount/i);
    const scheduleDaysInput = screen.getByLabelText(/Estimated Delay/i);
    const notesInput = screen.getByLabelText(/Impact Notes/i);

    await user.type(costAmountInput, "25000");
    await user.type(scheduleDaysInput, "7");
    await user.type(notesInput, "Pending structural review");

    const submitBtn = screen.getByRole("button", { name: /Submit RFI/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          costImpact: true,
          scheduleImpact: true,
          costAmount: 25000,
          scheduleDays: 7,
          impactNotes: "Pending structural review",
        }),
      );
    });
  });

  it("displays server error message if onSubmit rejects", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue({
      response: {
        data: {
          error: {
            message: "Project is currently locked or archived",
          },
        },
      },
    });
    renderModal({ onSubmit });

    await user.type(
      screen.getByLabelText(/Subject \/ Title/i),
      "Query on locked project",
    );
    await user.type(
      screen.getByLabelText(/Question \/ Details/i),
      "Details here",
    );

    const submitBtn = screen.getByRole("button", { name: /Submit RFI/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText("Project is currently locked or archived"),
      ).toBeInTheDocument();
    });
  });
});
