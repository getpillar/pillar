import { api } from "@/lib/api/core";
import type {
  FinancialLedgerRecordDTO,
  ProjectLedgerResponseDTO,
  CreateLedgerEntryPayload,
  LedgerFilterParams,
} from "@pillar/shared";

export const ledgerApi = {
  /**
   * Fetches the financial ledger for a project with optional filters.
   */
  getProjectLedger: async (
    projectId: string,
    params?: LedgerFilterParams,
  ): Promise<ProjectLedgerResponseDTO> => {
    const { data } = await api.get<{ data: ProjectLedgerResponseDTO }>(
      `/projects/${projectId}/ledger`,
      { params },
    );
    return data.data;
  },

  /**
   * Records a new manual ledger entry or adjustment for a project.
   */
  createEntry: async (
    projectId: string,
    payload: Omit<CreateLedgerEntryPayload, "projectId">,
  ): Promise<FinancialLedgerRecordDTO> => {
    const { data } = await api.post<{ data: FinancialLedgerRecordDTO }>(
      `/projects/${projectId}/ledger`,
      payload,
    );
    return data.data;
  },

  /**
   * Exports project ledger transactions as a downloadable CSV.
   */
  exportCsv: async (
    projectId: string,
    params?: LedgerFilterParams,
  ): Promise<Blob> => {
    const response = await api.get(`/projects/${projectId}/ledger/export/csv`, {
      params,
      responseType: "blob",
    });
    return response.data as Blob;
  },
};
