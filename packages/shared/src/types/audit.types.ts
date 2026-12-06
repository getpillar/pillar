import { z } from "zod";

export const auditActionSchema = z.enum([
  "create",
  "update",
  "delete",
  "upsert",
  "createMany",
  "updateMany",
  "deleteMany",
]);

export type AuditAction = z.infer<typeof auditActionSchema>;

export const getAuditLogsQuerySchema = z.object({
  model: z.string().optional(),
  recordId: z.string().optional(),
  action: auditActionSchema.optional(),
  userId: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type GetAuditLogsQuery = z.infer<typeof getAuditLogsQuerySchema>;

export interface SystemAuditLogItem {
  id: string;
  tenantId: string;
  userId: string | null;
  action: AuditAction;
  model: string;
  recordId: string;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  prevHash?: string | null;
  entryHash?: string | null;
  createdAt: string | Date;
  user?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface AuditIntegrityReport {
  tenantId: string;
  valid: boolean;
  checkedCount: number;
  hashedCount: number;
  unhashedLegacyCount: number;
  brokenAtLogId?: string;
  reason?: string;
}

export interface RecordFieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface RecordAuditDiff {
  id: string;
  action: AuditAction;
  createdAt: string | Date;
  userId: string | null;
  userName?: string | null;
  userEmail?: string | null;
  changes: RecordFieldChange[];
}
