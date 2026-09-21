import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  CreateEquipmentModal,
  type CreateEquipmentModalProps,
} from "@/features/equipment/components/CreateEquipmentModal";
import type { CreateEquipmentInput } from "@pillar/shared";

vi.mock("@/lib/api", () => ({
  projectsApi: {
    list: vi.fn().mockResolvedValue({
      data: {
        data: {
          items: [
            { id: "proj-101", name: "Highland Medical Tower", code: "HMT-01" },
            { id: "proj-102", name: "Riverside Bridge", code: "RSB-02" },
          ],
        },
      },
    }),
  },
}));

describe("CreateEquipmentModal", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const renderModal = (props: Partial<CreateEquipmentModalProps> = {}) => {
    const defaultProps: CreateEquipmentModalProps = {
      isOpen: true,
      onClose: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue({}),
      isSubmitting: false,
      ...props,
    };

    return {
      ...render(
        <QueryClientProvider client={queryClient}>
          <CreateEquipmentModal {...defaultProps} />
        </QueryClientProvider>,
      ),
      props: defaultProps,
    };
  };

  it("does not render when isOpen is false", () => {
    renderModal({ isOpen: false });
    expect(screen.queryByText("Add Equipment Asset")).not.toBeInTheDocument();
  });

  it("renders modal header, form inputs, and buttons when isOpen is true", async () => {
    renderModal({ isOpen: true });

    expect(screen.getByText("Add Equipment Asset")).toBeInTheDocument();
    expect(screen.getByLabelText(/Asset Tag \/ Barcode/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Asset Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Category/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Initial Condition/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Initial Status/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Manufacturer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Model/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Serial Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Assigned Project/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Storage Yard \/ Bay/i)).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Service Interval \(Days\)/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Operational Notes/i)).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: /Create Asset/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancel/i })).toBeInTheDocument();

    // Verify projects loaded in dropdown
    await waitFor(() => {
      expect(
        screen.getByRole("option", {
          name: /\[HMT-01\] Highland Medical Tower/i,
        }),
      ).toBeInTheDocument();
    });
  });

  it("validates that Asset Tag and Asset Name are required", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    const submitBtn = screen.getByRole("button", { name: /Create Asset/i });
    await user.click(submitBtn);

    // Form prevents submit or shows validation alert
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits valid equipment asset data with project assignment", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({});
    renderModal({ onSubmit });

    // Wait for projects dropdown
    await waitFor(() => {
      expect(
        screen.getByRole("option", {
          name: /\[HMT-01\] Highland Medical Tower/i,
        }),
      ).toBeInTheDocument();
    });

    const assetTagInput = screen.getByLabelText(/Asset Tag \/ Barcode/i);
    const nameInput = screen.getByLabelText(/Asset Name/i);
    const categorySelect = screen.getByLabelText(/Category/i);
    const conditionSelect = screen.getByLabelText(/Initial Condition/i);
    const statusSelect = screen.getByLabelText(/Initial Status/i);
    const manufacturerInput = screen.getByLabelText(/Manufacturer/i);
    const modelInput = screen.getByLabelText(/Model/i);
    const serialInput = screen.getByLabelText(/Serial Number/i);
    const projectSelect = screen.getByLabelText(/Assigned Project/i);
    const storageInput = screen.getByLabelText(/Storage Yard \/ Bay/i);
    const intervalInput = screen.getByLabelText(/Service Interval \(Days\)/i);
    const notesInput = screen.getByLabelText(/Operational Notes/i);

    fireEvent.change(assetTagInput, { target: { value: "EXC-320D-01" } });
    fireEvent.change(nameInput, {
      target: { value: "Caterpillar 320D Hydraulic Excavator" },
    });
    fireEvent.change(categorySelect, { target: { value: "heavy_equipment" } });
    fireEvent.change(conditionSelect, { target: { value: "excellent" } });
    fireEvent.change(statusSelect, { target: { value: "available" } });
    fireEvent.change(manufacturerInput, { target: { value: "Caterpillar" } });
    fireEvent.change(modelInput, { target: { value: "320D L" } });
    fireEvent.change(serialInput, { target: { value: "CAT320D00984" } });
    fireEvent.change(projectSelect, { target: { value: "proj-101" } });
    fireEvent.change(storageInput, { target: { value: "North Yard Bay 3" } });
    fireEvent.change(intervalInput, { target: { value: "90" } });
    fireEvent.change(notesInput, {
      target: { value: "Scheduled for initial site mobilization." },
    });

    const submitBtn = screen.getByRole("button", { name: /Create Asset/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    const calledPayload: CreateEquipmentInput = onSubmit.mock.calls[0][0];
    expect(calledPayload).toEqual({
      assetTag: "EXC-320D-01",
      name: "Caterpillar 320D Hydraulic Excavator",
      category: "heavy_equipment",
      condition: "excellent",
      status: "available",
      manufacturer: "Caterpillar",
      model: "320D L",
      serialNumber: "CAT320D00984",
      currentProjectId: "proj-101",
      storageLocation: "North Yard Bay 3",
      maintenanceIntervalDays: 90,
      notes: "Scheduled for initial site mobilization.",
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
