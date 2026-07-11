import { api } from "@/lib/api/core";
import type {
  VendorLeaderboardEntry,
  VendorRiskProfile,
  VendorPerformanceLog,
  ConcentrationRisk,
  CreateVendorPerformanceLogInput,
} from "@pillar/shared";

export const vendorRiskApi = {
  /** Ranked vendor leaderboard for the tenant */
  getLeaderboard: async (): Promise<VendorLeaderboardEntry[]> => {
    const res = await api.get<{ data: VendorLeaderboardEntry[] }>(
      "/vendor-risk/leaderboard",
    );
    return res.data.data;
  },

  /** Live-computed risk profile for one vendor */
  getProfile: async (vendorId: string): Promise<VendorRiskProfile> => {
    const res = await api.get<{ data: VendorRiskProfile }>(
      `/vendor-risk/vendors/${vendorId}/profile`,
    );
    return res.data.data;
  },

  /** Paginated performance log history */
  getLogs: async (
    vendorId: string,
    params?: { page?: number; limit?: number; category?: string },
  ) => {
    const res = await api.get<{
      data: VendorPerformanceLog[];
      meta: { total: number; totalPages: number };
    }>(`/vendor-risk/vendors/${vendorId}/logs`, { params });
    return res.data;
  },

  /** Log a new performance event */
  createLog: async (
    vendorId: string,
    data: Omit<CreateVendorPerformanceLogInput, "vendorId">,
  ) => {
    const res = await api.post<{ data: VendorPerformanceLog }>(
      `/vendor-risk/vendors/${vendorId}/logs`,
      { ...data, vendorId },
    );
    return res.data.data;
  },

  /** Force score recalculation and persist to Vendor row */
  recalculate: async (vendorId: string): Promise<VendorRiskProfile> => {
    const res = await api.post<{ data: VendorRiskProfile }>(
      `/vendor-risk/vendors/${vendorId}/recalculate`,
    );
    return res.data.data;
  },

  /** Concentration risk analysis per project */
  getConcentration: async (projectId: string): Promise<ConcentrationRisk> => {
    const res = await api.get<{ data: ConcentrationRisk }>(
      `/vendor-risk/concentration/${projectId}`,
    );
    return res.data.data;
  },
};
