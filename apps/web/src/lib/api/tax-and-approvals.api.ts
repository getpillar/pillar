import { api } from "@/lib/api/core";
import type {
  ApprovalEntityType,
  ApprovalMatrixDTO,
  ApprovalRequestDTO,
  ComputedTaxSummaryDTO,
  CreateApprovalMatrixPayload,
  CreateTaxProfilePayload,
  TaxCalculationPreviewPayload,
  TaxEntityType,
  TaxLineDTO,
  TaxProfileDTO,
  UpdateApprovalMatrixPayload,
  UpdateTaxProfilePayload,
} from "@pillar/shared";

export const taxAndApprovalsApi = {
  // Tax Profiles
  listTaxProfiles: async (includeInactive = false) => {
    const { data } = await api.get<{ data: TaxProfileDTO[] }>(
      "/finance/tax-profiles",
      { params: includeInactive ? { includeInactive: true } : undefined },
    );
    return data.data;
  },

  createTaxProfile: async (payload: CreateTaxProfilePayload) => {
    const { data } = await api.post<{ data: TaxProfileDTO }>(
      "/finance/tax-profiles",
      payload,
    );
    return data.data;
  },

  updateTaxProfile: async (id: string, payload: UpdateTaxProfilePayload) => {
    const { data } = await api.patch<{ data: TaxProfileDTO }>(
      `/finance/tax-profiles/${id}`,
      payload,
    );
    return data.data;
  },

  deleteTaxProfile: async (id: string) => {
    await api.delete(`/finance/tax-profiles/${id}`);
  },

  previewTax: async (payload: TaxCalculationPreviewPayload) => {
    const { data } = await api.post<{ data: ComputedTaxSummaryDTO }>(
      "/finance/tax-profiles/preview",
      payload,
    );
    return data.data;
  },

  listEntityTaxLines: async (entityType: TaxEntityType, entityId: string) => {
    const { data } = await api.get<{ data: TaxLineDTO[] }>(
      "/finance/tax-lines",
      { params: { entityType, entityId } },
    );
    return data.data;
  },

  // Approval Matrices
  listApprovalMatrices: async (entityType?: ApprovalEntityType) => {
    const { data } = await api.get<{ data: ApprovalMatrixDTO[] }>(
      "/finance/approval-matrices",
      { params: entityType ? { entityType } : undefined },
    );
    return data.data;
  },

  createApprovalMatrix: async (payload: CreateApprovalMatrixPayload) => {
    const { data } = await api.post<{ data: ApprovalMatrixDTO }>(
      "/finance/approval-matrices",
      payload,
    );
    return data.data;
  },

  updateApprovalMatrix: async (
    id: string,
    payload: UpdateApprovalMatrixPayload,
  ) => {
    const { data } = await api.patch<{ data: ApprovalMatrixDTO }>(
      `/finance/approval-matrices/${id}`,
      payload,
    );
    return data.data;
  },

  deleteApprovalMatrix: async (id: string) => {
    await api.delete(`/finance/approval-matrices/${id}`);
  },

  // Approval Queue
  listApprovalRequests: async (params?: {
    status?: string;
    entityType?: ApprovalEntityType;
    entityId?: string;
  }) => {
    const { data } = await api.get<{ data: ApprovalRequestDTO[] }>(
      "/finance/approvals",
      { params },
    );
    return data.data;
  },

  approveRequest: async (id: string, comments?: string) => {
    const { data } = await api.post<{ data: Record<string, unknown> }>(
      `/finance/approvals/${id}/approve`,
      comments ? { comments } : {},
    );
    return data.data;
  },

  rejectRequest: async (id: string, comments?: string) => {
    const { data } = await api.post<{ data: Record<string, unknown> }>(
      `/finance/approvals/${id}/reject`,
      comments ? { comments } : {},
    );
    return data.data;
  },
};
