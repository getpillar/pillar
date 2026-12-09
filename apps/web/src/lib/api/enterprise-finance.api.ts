import { api } from "@/lib/api/core";
import type {
  AccountingPeriodDTO,
  ConsolidatedFinancialReportDTO,
  CreateAccountingPeriodPayload,
  CreateLegalEntityPayload,
  FxRateDTO,
  LegalEntityDTO,
  TransitionAccountingPeriodPayload,
  UpdateLegalEntityPayload,
  UpsertFxRatePayload,
} from "@pillar/shared";

export const enterpriseFinanceApi = {
  // Legal Entities (Holding / Subsidiary / SPV / JV)
  listLegalEntities: async () => {
    const { data } = await api.get<{ data: LegalEntityDTO[] }>(
      "/finance/legal-entities",
    );
    return data.data;
  },

  createLegalEntity: async (payload: CreateLegalEntityPayload) => {
    const { data } = await api.post<{ data: LegalEntityDTO }>(
      "/finance/legal-entities",
      payload,
    );
    return data.data;
  },

  updateLegalEntity: async (id: string, payload: UpdateLegalEntityPayload) => {
    const { data } = await api.patch<{ data: LegalEntityDTO }>(
      `/finance/legal-entities/${id}`,
      payload,
    );
    return data.data;
  },

  deleteLegalEntity: async (id: string) => {
    await api.delete(`/finance/legal-entities/${id}`);
  },

  assignProjectLegalEntity: async (
    projectId: string,
    legalEntityId: string | null,
  ) => {
    const { data } = await api.patch<{
      data: {
        id: string;
        name: string;
        currency: string;
        legalEntityId: string | null;
      };
    }>(`/finance/projects/${projectId}/legal-entity`, { legalEntityId });
    return data.data;
  },

  // Accounting Periods
  listAccountingPeriods: async (params?: {
    legalEntityId?: string;
    status?: string;
  }) => {
    const { data } = await api.get<{ data: AccountingPeriodDTO[] }>(
      "/finance/accounting-periods",
      { params },
    );
    return data.data;
  },

  createAccountingPeriod: async (payload: CreateAccountingPeriodPayload) => {
    const { data } = await api.post<{ data: AccountingPeriodDTO }>(
      "/finance/accounting-periods",
      payload,
    );
    return data.data;
  },

  transitionAccountingPeriod: async (
    id: string,
    payload: TransitionAccountingPeriodPayload,
  ) => {
    const { data } = await api.patch<{ data: AccountingPeriodDTO }>(
      `/finance/accounting-periods/${id}/status`,
      payload,
    );
    return data.data;
  },

  // Multi-Currency FX Rates
  listFxRates: async (params?: {
    baseCurrency?: string;
    quoteCurrency?: string;
  }) => {
    const { data } = await api.get<{ data: FxRateDTO[] }>("/finance/fx-rates", {
      params,
    });
    return data.data;
  },

  upsertFxRate: async (payload: UpsertFxRatePayload) => {
    const { data } = await api.post<{ data: FxRateDTO }>(
      "/finance/fx-rates",
      payload,
    );
    return data.data;
  },

  // Consolidated Financial Rollup
  getConsolidationSummary: async (params?: {
    rootEntityId?: string;
    reportingCurrency?: string;
    asOfDate?: string;
  }) => {
    const { data } = await api.get<{ data: ConsolidatedFinancialReportDTO }>(
      "/finance/consolidation/summary",
      { params },
    );
    return data.data;
  },
};
