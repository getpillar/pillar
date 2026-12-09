export type LedgerEntryType = "CREDIT" | "DEBIT";

export type LedgerSourceCategory =
  | "EXPENSE"
  | "PAYMENT_APPLICATION"
  | "PURCHASE_ORDER"
  | "CHECK_RUN"
  | "CHANGE_ORDER"
  | "RETAINAGE"
  | "MANUAL_ADJUSTMENT";

export interface FinancialLedgerRecordDTO {
  id: string;
  tenantId: string;
  projectId: string;
  legalEntityId?: string | null;
  amount: number | string;
  currency: string;
  baseCurrency?: string;
  fxRate?: number | string;
  baseAmount?: number | string;
  entryType: LedgerEntryType | string;
  sourceCategory: LedgerSourceCategory | string;
  sourceId: string;
  description: string;
  metadata?: Record<string, unknown> | null;
  recordedAt: string;
  recordedBy?: string | null;
}

export interface LedgerCurrencyTotalsDTO {
  currency: string;
  totalCredits: number;
  totalDebits: number;
  balance: number;
}

export interface ProjectLedgerResponseDTO {
  records: FinancialLedgerRecordDTO[];
  totalCount: number;
  currency?: string;
  hasMixedCurrencies?: boolean;
  totalsByCurrency?: LedgerCurrencyTotalsDTO[];
  balance: number | null;
  totalCredits: number | null;
  totalDebits: number | null;
}

export interface CreateLedgerEntryPayload {
  projectId: string;
  amount: number;
  currency?: string;
  entryType: LedgerEntryType;
  sourceCategory: LedgerSourceCategory;
  sourceId?: string;
  description: string;
  metadata?: Record<string, unknown>;
}

export interface LedgerFilterParams {
  limit?: number;
  offset?: number;
  currency?: string;
  entryType?: LedgerEntryType;
  sourceCategory?: LedgerSourceCategory;
  startDate?: string;
  endDate?: string;
  search?: string;
}
