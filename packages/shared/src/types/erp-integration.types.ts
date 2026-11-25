export type ErpProvider =
  | "quickbooks_online"
  | "sage_300"
  | "procore"
  | "xero"
  | "custom";

export type ErpProviderStatus = "active" | "coming_soon";

export interface ErpProviderMetadata {
  id: ErpProvider;
  name: string;
  status: ErpProviderStatus;
  description: string;
  supportedEntities: (
    | "invoice"
    | "expense"
    | "budget_item"
    | "purchase_order"
  )[];
}

export const ACTIVE_ERP_PROVIDERS: readonly ErpProvider[] = [
  "quickbooks_online",
] as const;

export const COMING_SOON_ERP_PROVIDERS: readonly ErpProvider[] = [
  "sage_300",
  "procore",
  "xero",
  "custom",
] as const;

export const ERP_PROVIDERS_METADATA: readonly ErpProviderMetadata[] = [
  {
    id: "quickbooks_online",
    name: "QuickBooks Online",
    status: "active",
    description: "Two-way sync for invoices, expenses, and budget line items.",
    supportedEntities: ["invoice", "expense", "budget_item", "purchase_order"],
  },
  {
    id: "sage_300",
    name: "Sage 300 CRE",
    status: "coming_soon",
    description:
      "Enterprise construction accounting and job costing synchronization.",
    supportedEntities: ["invoice", "expense", "budget_item"],
  },
  {
    id: "procore",
    name: "Procore",
    status: "coming_soon",
    description:
      "Direct synchronization with Procore financials and project management.",
    supportedEntities: ["budget_item", "purchase_order"],
  },
  {
    id: "xero",
    name: "Xero",
    status: "coming_soon",
    description:
      "Cloud-based accounting synchronization for modern construction teams.",
    supportedEntities: ["invoice", "expense"],
  },
] as const;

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

export interface ErpEntityMapping {
  id: string;
  tenantId: string;
  erpConnectionId: string;
  entityType: string;
  internalId: string;
  externalId: string;
  externalRef?: string | null;
  lastSyncedAt?: Date | string | null;
  syncHash?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface CreateErpConnectionInput {
  provider: ErpProvider;
  displayName: string;
  credentials?: string;
  refreshToken?: string;
  webhookSecret?: string;
  syncConfig?: Partial<ErpSyncConfig>;
}

export interface UpdateErpConnectionInput {
  displayName?: string;
  status?: ErpConnectionStatus;
  credentials?: string;
  refreshToken?: string;
  webhookSecret?: string;
  syncConfig?: Partial<ErpSyncConfig>;
}

export interface CreateErpEntityMappingInput {
  entityType: string;
  internalId: string;
  externalId: string;
  externalRef?: string;
}

export interface UpdateErpEntityMappingInput {
  externalId?: string;
  externalRef?: string;
}

export interface ResolveErpConflictInput {
  resolutionAction: "use_pillar" | "use_erp" | "manual_override";
  resolutionNotes: string;
}

export interface ErpSyncLogsQuery {
  page?: number;
  limit?: number;
  status?: string;
  entityType?: string;
  syncType?: "manual" | "scheduled" | "webhook" | "retry";
  direction?: "push" | "pull";
  from?: string;
  to?: string;
}

export interface ErpConnectionsQuery {
  page?: number;
  limit?: number;
  provider?: ErpProvider;
  status?: ErpConnectionStatus;
}

export interface ErpEntityMappingsQuery {
  page?: number;
  limit?: number;
  entityType?: string;
  search?: string;
}
