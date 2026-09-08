import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CreateBidPackageModal } from "@/features/procurement/components/CreateBidPackageModal";
import { api } from "@/lib/api/core";
import { toast } from "sonner";

vi.mock("@/lib/api/core", () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("CreateBidPackageModal", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  const renderModal = (
    props: {
      isOpen?: boolean;
      onClose?: () => void;
      projectId?: string;
      onSuccess?: () => void;
    } = {},
  ) => {
    const defaultProps = {
      isOpen: true,
      onClose: vi.fn(),
      projectId: "proj-123",
      ...props,
    };

    return {
      ...render(
        <QueryClientProvider client={queryClient}>
          <CreateBidPackageModal {...defaultProps} />
        </QueryClientProvider>,
      ),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false", () => {
    renderModal({ isOpen: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders modal elements correctly when isOpen is true", () => {
    renderModal({ isOpen: true });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Create Bid Package" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Package Title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Due Date/i)).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Scope of Work \/ Instructions/i),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Item #1 Description/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add Line Item/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create Bid Package" }),
    ).toBeInTheDocument();
  });

  it("allows adding and removing line items while preventing removal of the last item", async () => {
    const user = userEvent.setup();
    renderModal();

    // Initially 1 line item
    expect(screen.getAllByPlaceholderText(/Item #/i)).toHaveLength(1);

    // Add another line item
    const addButton = screen.getByRole("button", { name: /Add Line Item/i });
    await user.click(addButton);

    expect(screen.getAllByPlaceholderText(/Item #/i)).toHaveLength(2);

    // Remove the second item
    const removeButtons = screen.getAllByRole("button", {
      name: /Remove line item/i,
    });
    expect(removeButtons).toHaveLength(2);
    await user.click(removeButtons[1]);

    // Back to 1 line item
    expect(screen.getAllByPlaceholderText(/Item #/i)).toHaveLength(1);

    // The single remaining remove button should be disabled
    const remainingRemoveButton = screen.getByRole("button", {
      name: /Remove line item 1/i,
    });
    expect(remainingRemoveButton).toBeDisabled();
  });

  it("validates required title before submission", async () => {
    const user = userEvent.setup();
    renderModal();

    // Fill in item description but leave title blank
    const itemDescInput = screen.getByPlaceholderText(/Item #1 Description/i);
    await user.type(itemDescInput, "Concrete pour 500 sq ft");

    const submitButton = screen.getByRole("button", {
      name: "Create Bid Package",
    });
    await user.click(submitButton);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Package title is required.",
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  it("validates that all line items have descriptions", async () => {
    const user = userEvent.setup();
    renderModal();

    const titleInput = screen.getByLabelText(/Package Title/i);
    await user.type(titleInput, "Structural Steel");

    // Clear the item description (leave blank)
    const itemDescInput = screen.getByPlaceholderText(/Item #1 Description/i);
    await user.clear(itemDescInput);

    const submitButton = screen.getByRole("button", {
      name: "Create Bid Package",
    });
    await user.click(submitButton);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Line item #1 must have a description.",
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  it("submits the form successfully and triggers callbacks", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    const mockResponse = {
      id: "pkg-999",
      projectId: "proj-123",
      title: "Electrical Works",
      scopeOfWork: "Complete electrical rough-in and panels",
      status: "DRAFT" as const,
    };

    vi.mocked(api.post).mockResolvedValue({
      data: { data: mockResponse },
    });

    renderModal({ onClose, onSuccess });

    // Fill title
    await user.type(
      screen.getByLabelText(/Package Title/i),
      "Electrical Works",
    );

    // Fill scope of work
    await user.type(
      screen.getByLabelText(/Scope of Work \/ Instructions/i),
      "Complete electrical rough-in and panels",
    );

    // Fill line item 1
    await user.type(
      screen.getByPlaceholderText(/Item #1 Description/i),
      "200A Distribution Panel",
    );
    await user.type(screen.getByPlaceholderText("Quantity"), "2");
    await user.type(screen.getByPlaceholderText(/Unit/i), "units");

    // Click submit
    const submitButton = screen.getByRole("button", {
      name: "Create Bid Package",
    });
    await user.click(submitButton);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/bidding/projects/proj-123/bid-packages",
        {
          title: "Electrical Works",
          scopeOfWork: "Complete electrical rough-in and panels",
          dueDate: undefined,
          items: [
            {
              description: "200A Distribution Panel",
              estimatedQuantity: 2,
              unit: "units",
            },
          ],
        },
      );
    });

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        "Bid package created successfully",
      );
      expect(onSuccess).toHaveBeenCalledWith(mockResponse);
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("handles api error gracefully", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockRejectedValue(new Error("Network server error"));

    renderModal();

    await user.type(screen.getByLabelText(/Package Title/i), "HVAC Ductwork");
    await user.type(
      screen.getByPlaceholderText(/Item #1 Description/i),
      "Supply and return ducts",
    );

    const submitButton = screen.getByRole("button", {
      name: "Create Bid Package",
    });
    await user.click(submitButton);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Network server error",
      );
      expect(toast.error).toHaveBeenCalledWith("Network server error");
    });
  });
});
