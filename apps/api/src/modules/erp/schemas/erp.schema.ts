import { z } from "zod";

export const ERP_PROVIDER = [
  "quickbooks_online",
  "sage_300",
  "procore",
  "xero",
  "custom",
] as const;

export const ERP_CONNECTION_STATUS = [
  "disconnected",
  "connecting",
  "connected",
  "error",
  "suspended",
] as const;

export const ERP_SYNC_DIRECTION = ["push", "pull", "bidirectional"] as const;

export const syncConfigSchema = z.object({
  syncExpenses: z.boolean().default(true),
  syncPurchaseOrders: z.boolean().default(false),
  syncBudgetItems: z.boolean().default(false),
  syncDirection: z.enum(ERP_SYNC_DIRECTION).default("pull"),
  autoSync: z.boolean().default(false),
  syncIntervalMins: z.number().int().min(5).max(1440).default(60),
  accountMappings: z
    .array(
      z.object({
        btCategory: z.string(),
        erpAccountId: z.string(),
      }),
    )
    .default([]),
});

export const createConnectionSchema = z.object({
  provider: z.enum(ERP_PROVIDER),
  displayName: z.string().min(1).max(255),
  credentials: z.string().optional(),
  refreshToken: z.string().optional(),
  webhookSecret: z.string().optional(),
  syncConfig: syncConfigSchema.partial().optional(),
});

export const updateConnectionSchema = z.object({
  displayName: z.string().min(1).max(255).optional(),
  status: z.enum(ERP_CONNECTION_STATUS).optional(),
  credentials: z.string().optional(),
  refreshToken: z.string().optional(),
  webhookSecret: z.string().optional(),
  syncConfig: syncConfigSchema.partial().optional(),
});

export const erpConnectionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  provider: z.enum(ERP_PROVIDER).optional(),
  status: z.enum(ERP_CONNECTION_STATUS).optional(),
});

export const erpSyncLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.string().optional(),
  entityType: z.string().optional(),
  syncType: z.enum(["manual", "scheduled", "webhook", "retry"]).optional(),
  direction: z.enum(["push", "pull"]).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export const resolveConflictSchema = z.object({
  resolutionAction: z.enum(["use_pillar", "use_erp", "manual_override"]),
  resolutionNotes: z.string().min(1).max(1000),
});

export const createEntityMappingSchema = z.object({
  entityType: z.string().min(1).max(50),
  internalId: z.string().min(1).max(255),
  externalId: z.string().min(1).max(255),
  externalRef: z.string().max(255).optional(),
});

export const updateEntityMappingSchema = z.object({
  externalId: z.string().min(1).max(255).optional(),
  externalRef: z.string().max(255).optional(),
});

export const entityMappingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  entityType: z.string().optional(),
  search: z.string().optional(),
});

export type CreateConnectionDTO = z.infer<typeof createConnectionSchema>;
export type UpdateConnectionDTO = z.infer<typeof updateConnectionSchema>;
export type ErpConnectionsQueryDTO = z.infer<typeof erpConnectionsQuerySchema>;
export type ErpSyncLogsQueryDTO = z.infer<typeof erpSyncLogsQuerySchema>;
export type ResolveConflictDTO = z.infer<typeof resolveConflictSchema>;
export type CreateEntityMappingDTO = z.infer<typeof createEntityMappingSchema>;
export type UpdateEntityMappingDTO = z.infer<typeof updateEntityMappingSchema>;
export type EntityMappingsQueryDTO = z.infer<typeof entityMappingsQuerySchema>;
