import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";
import { useInventory } from "@/features/inventory/hooks/useInventory";
import { useExpenses } from "@/features/budget/hooks/useExpenses";
import { useWorkers } from "@/features/labor/hooks/useWorkers";
import { useTimecards } from "@/features/labor/hooks/useTimecards";
import { materialsApi, workerApi } from "@/lib/api";
import { timecardApi } from "@/lib/api/timecards.api";
import type { Timecard, TimecardEntry } from "@pillar/shared";

// Mock sonner
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

// Mock react-router-dom
vi.mock("react-router-dom", () => ({
  useParams: () => ({ projectId: "test-proj-123" }),
  useNavigate: () => vi.fn(),
}));

// Mock APIs
vi.mock("@/lib/api", () => ({
  materialsApi: {
    getSummary: vi.fn().mockResolvedValue({ totalCount: 10 }),
    getProjectMaterials: vi.fn().mockResolvedValue([]),
    scanQrCode: vi.fn(),
  },
  workerApi: {
    getWorkers: vi.fn().mockResolvedValue([]),
    createWorker: vi.fn(),
  },
  expenseApi: {
    list: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  api: {
    get: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

vi.mock("@/lib/api/timecards.api", () => ({
  timecardApi: {
    getProjectTimecards: vi.fn().mockResolvedValue([]),
    clockIn: vi.fn(),
    clockOut: vi.fn(),
  },
}));

describe("Toast Standardization & Error Extraction", () => {
  let queryClient: QueryClient;
  let alertSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  describe("getErrorMessage utility", () => {
    it("returns the fallback when error is undefined or null", () => {
      expect(getErrorMessage(undefined, "Fallback")).toBe("Fallback");
      expect(getErrorMessage(null, "Fallback")).toBe("Fallback");
    });

    it("returns direct string errors as-is", () => {
      expect(getErrorMessage("Direct error string")).toBe(
        "Direct error string",
      );
    });

    it("extracts nested error.response.data.error.message", () => {
      const err = {
        response: {
          data: {
            error: { message: "Fastify detailed error message" },
          },
        },
      };
      expect(getErrorMessage(err)).toBe("Fastify detailed error message");
    });

    it("extracts error.response.data.error when it is a string", () => {
      const err = {
        response: {
          data: {
            error: "Resource already exists",
          },
        },
      };
      expect(getErrorMessage(err)).toBe("Resource already exists");
    });

    it("extracts error.response.data.message when present", () => {
      const err = {
        response: {
          data: {
            message: "Standard API failure message",
          },
        },
      };
      expect(getErrorMessage(err)).toBe("Standard API failure message");
    });

    it("extracts error.message from Error instances", () => {
      const err = new Error("Network timeout occurred");
      expect(getErrorMessage(err)).toBe("Network timeout occurred");
    });
  });

  describe("useInventory hook toast integration", () => {
    it("invokes toast.error on QR scan failure and never calls window.alert", async () => {
      vi.mocked(materialsApi.scanQrCode).mockRejectedValueOnce(
        new Error("Not found"),
      );

      const { result } = renderHook(() => useInventory(), { wrapper });

      await act(async () => {
        await result.current.handleScan("invalid-qr");
      });

      expect(toast.error).toHaveBeenCalledWith(
        "Material not found for this QR code.",
      );
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });

  describe("useExpenses hook toast integration", () => {
    it("invokes toast.info on generateReport and never calls window.alert", () => {
      const { result } = renderHook(() => useExpenses(), { wrapper });

      act(() => {
        result.current.generateReport();
      });

      expect(toast.info).toHaveBeenCalledWith(
        "Expense report export started...",
      );
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });

  describe("useWorkers hook toast integration", () => {
    it("invokes toast.error with parsed message on mutation failure", async () => {
      vi.mocked(workerApi.createWorker).mockRejectedValueOnce({
        response: {
          data: {
            error: { message: "Worker with SSN already exists" },
          },
        },
      });

      const { result } = renderHook(() => useWorkers(), { wrapper });

      const form = document.createElement("form");
      const nameInput = document.createElement("input");
      nameInput.name = "name";
      nameInput.value = "John Doe";
      const roleInput = document.createElement("input");
      roleInput.name = "role";
      roleInput.value = "Carpenter";
      form.appendChild(nameInput);
      form.appendChild(roleInput);

      await act(async () => {
        result.current.handleCreate({
          preventDefault: vi.fn(),
          currentTarget: form,
        } as unknown as React.FormEvent<HTMLFormElement>);
      });

      expect(toast.error).toHaveBeenCalledWith(
        "Worker with SSN already exists",
      );
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });

  describe("useTimecards hook toast integration", () => {
    it("invokes toast.error when attempting to clock without selecting a worker", () => {
      const { result } = renderHook(() => useTimecards(), { wrapper });

      act(() => {
        result.current.handleClockEvent(37.77, -122.41, 10);
      });

      expect(toast.error).toHaveBeenCalledWith("Please select a worker first.");
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it("invokes toast.success when worker clocks in successfully", async () => {
      vi.mocked(timecardApi.clockIn).mockResolvedValueOnce({
        timecard: { id: "card-1" } as unknown as Timecard,
        entry: { id: "entry-1" } as unknown as TimecardEntry,
      });

      const { result } = renderHook(() => useTimecards(), { wrapper });

      act(() => {
        result.current.setSelectedWorkerId("worker-1");
      });

      await act(async () => {
        result.current.handleClockEvent(37.77, -122.41, 10);
      });

      expect(toast.success).toHaveBeenCalledWith("Clocked in successfully");
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });
});
