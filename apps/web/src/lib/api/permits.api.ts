import { api } from "@/lib/api/core";
import type {
  CreatePermitInput,
  UpdatePermitInput,
  ApprovePermitInput,
  PermitQueryInput,
  ExpiringPermitQueryInput,
  Permit,
} from "@pillar/shared";

export interface PaginatedPermitsResponse {
  success: boolean;
  data: Permit[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export const permitsApi = {
  listByProject: (projectId: string, params?: PermitQueryInput) =>
    api.get<PaginatedPermitsResponse>(`/permits/projects/${projectId}`, {
      params,
    }),

  getById: (id: string) =>
    api.get<{ success: boolean; data: Permit }>(`/permits/${id}`),

  create: (data: CreatePermitInput) =>
    api.post<{ success: boolean; data: Permit }>("/permits", data),

  update: (id: string, data: UpdatePermitInput) =>
    api.patch<{ success: boolean; data: Permit }>(`/permits/${id}`, data),

  submit: (id: string) =>
    api.post<{ success: boolean; data: Permit }>(`/permits/${id}/submit`),

  approve: (id: string, data?: ApprovePermitInput) =>
    api.post<{ success: boolean; data: Permit }>(
      `/permits/${id}/approve`,
      data ?? {},
    ),

  delete: (id: string) => api.delete(`/permits/${id}`),

  getExpiring: (params?: ExpiringPermitQueryInput) =>
    api.get<PaginatedPermitsResponse>("/permits/expiring", { params }),
};
