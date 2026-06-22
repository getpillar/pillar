export type ErpProvider =
  | "quickbooks_online"
  | "sage_300"
  | "procore"
  | "xero"
  | "custom";
export type ErpConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error"
  | "suspended";
export type ErpSyncDirection = "push" | "pull" | "bidirectional";

export interface ErpAccountMapping {
  btCategory: string;
  erpAccountId: string;
}

export interface ErpSyncConfig {
  syncExpenses: boolean;
  syncPurchaseOrders: boolean;
  syncBudgetItems: boolean;
  syncDirection: ErpSyncDirection;
  autoSync: boolean;
  syncIntervalMins: number;
  accountMappings: ErpAccountMapping[];
}

export interface ErpConnection {
  id: string;
  tenantId: string;
  provider: ErpProvider;
  displayName: string;
  status: ErpConnectionStatus;

  // Excluded sensitive credentials in the shared DTO:
  // credentials, refreshToken, webhookSecret

  syncConfig: ErpSyncConfig;

  lastSyncAt: Date | string | null;
  lastSyncStatus: string | null;
  lastSyncItemCount: number | null;
  lastSyncErrorCount: number | null;

  connectedBy: string | null;
  connectedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ErpSyncLog {
  id: string;
  tenantId: string;
  erpConnectionId: string;

  syncType: "manual" | "scheduled" | "webhook" | "retry";
  direction: "push" | "pull";
  entityType:
    | "expense"
    | "purchase_order"
    | "budget_item"
    | "payment"
    | "invoice";
  entityId: string | null;
  externalId: string | null;

  status:
    | "pending"
    | "in_progress"
    | "success"
    | "failed"
    | "conflict"
    | "skipped";
  errorMessage: string | null;
  errorCode: string | null;

  requestPayload?: unknown;
  responsePayload?: unknown;

  conflictType: string | null;
  conflictDetails?: unknown;
  resolvedAt: Date | string | null;
  resolvedBy: string | null;

  startedAt: Date | string;
  completedAt: Date | string | null;
}
