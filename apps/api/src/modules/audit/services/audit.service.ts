import { prisma, verifyAuditHashChain } from "@pillar/database";
import type {
  AuditAction,
  AuditIntegrityReport,
  GetAuditLogsQuery,
  RecordAuditDiff,
  RecordFieldChange,
} from "@pillar/shared";
import { formatCsvRow } from "@/common/utils/csv.util.js";
import { runWithDbTimeout } from "@/common/utils/db-timeout.util.js";

const SENSITIVE_AUDIT_FIELDS = new Set([
  "password",
  "passwordHash",
  "refreshToken",
  "token",
  "secret",
  "apiKey",
  "privateKey",
  "accessKey",
  "ssn",
]);

export class AuditService {
  static async listAuditLogs(tenantId: string, query: GetAuditLogsQuery) {
    const { model, recordId, action, userId, startDate, endDate, page, limit } =
      query;

    const where: Record<string, unknown> = { tenantId };

    if (model) where.model = model;
    if (recordId) where.recordId = recordId;
    if (action) where.action = action;
    if (userId) where.userId = userId;

    if (startDate || endDate) {
      where.createdAt = {
        ...(startDate ? { gte: new Date(startDate) } : {}),
        ...(endDate ? { lte: new Date(endDate) } : {}),
      };
    }

    const skip = (page - 1) * limit;

    const [items, total] = await runWithDbTimeout(10000, (db) =>
      Promise.all([
        db.systemAuditLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        }),
        db.systemAuditLog.count({ where }),
      ]),
    );

    return {
      items: items.map((item) => ({
        ...item,
        action: item.action as AuditAction,
        oldData: (item.oldData as Record<string, unknown>) || null,
        newData: (item.newData as Record<string, unknown>) || null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  static async getRecordHistory(
    tenantId: string,
    model: string,
    recordId: string,
  ): Promise<RecordAuditDiff[]> {
    const logs = await prisma.systemAuditLog.findMany({
      where: {
        tenantId,
        model,
        recordId,
      },
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    });

    return logs.map((log) => {
      const oldObj = (log.oldData as Record<string, unknown>) || {};
      const newObj = (log.newData as Record<string, unknown>) || {};
      const changes: RecordFieldChange[] = [];

      const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);

      for (const key of keys) {
        if (["id", "tenantId", "createdAt", "updatedAt"].includes(key))
          continue;

        const oldVal = oldObj[key];
        const newVal = newObj[key];

        if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
          const isSensitive = SENSITIVE_AUDIT_FIELDS.has(key);
          changes.push({
            field: key,
            oldValue: isSensitive ? "[REDACTED]" : (oldVal ?? null),
            newValue: isSensitive ? "[REDACTED]" : (newVal ?? null),
          });
        }
      }

      return {
        id: log.id,
        action: log.action as AuditAction,
        createdAt: log.createdAt,
        userId: log.userId,
        userName: log.user?.name || null,
        userEmail: log.user?.email || null,
        changes,
      };
    });
  }

  static async exportAuditLogsCsv(
    tenantId: string,
    query: GetAuditLogsQuery,
  ): Promise<string> {
    const { items } = await this.listAuditLogs(tenantId, {
      ...query,
      page: 1,
      limit: 1000,
    });

    const headers = [
      "Log ID",
      "Timestamp",
      "Action",
      "Model",
      "Record ID",
      "User Name",
      "User Email",
    ];

    const rows = items.map((log) => [
      log.id,
      new Date(log.createdAt).toISOString(),
      log.action,
      log.model,
      log.recordId,
      log.user?.name || "System / API",
      log.user?.email || "N/A",
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map((row) => formatCsvRow(row)),
    ].join("\n");

    return csvContent;
  }

  /**
   * Verifies cryptographic hash-chain integrity across a tenant's audit logs.
   */
  static async verifyAuditChain(
    tenantId: string,
    options?: { limit?: number },
  ): Promise<AuditIntegrityReport> {
    const take = Math.min(Math.max(options?.limit ?? 10000, 1), 50000);
    const logs = await prisma.systemAuditLog.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take,
    });

    return verifyAuditHashChain(tenantId, logs);
  }
}
