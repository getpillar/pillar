import zlib from "node:zlib";
import { promisify } from "node:util";
import type { PrismaClient } from "@pillar/database";
import { prisma as defaultPrisma } from "@pillar/database";
import { storageService } from "@/common/services/storage.service.js";
import { logger } from "@/common/logger.js";
import { pLimitMap } from "@/common/utils/async.util.js";

const gzip = promisify(zlib.gzip);

export interface ArchivalOptions {
  retentionDays?: number;
  batchSize?: number;
  dryRun?: boolean;
  concurrency?: number;
}

export interface TenantArchivalResult {
  tenantId: string;
  cutoffDate: Date;
  archivedCount: number;
  prunedCount: number;
  dryRun: boolean;
  archiveFiles: string[];
  totalBytesCompressed: number;
  durationMs: number;
}

export interface GlobalArchivalSummary {
  totalTenants: number;
  processedTenants: number;
  failedTenants: number;
  totalArchived: number;
  totalPruned: number;
  totalBytesCompressed: number;
  dryRun: boolean;
  durationMs: number;
  results: TenantArchivalResult[];
}

export class AuditArchivalService {
  public static readonly DEFAULT_RETENTION_DAYS = 90;
  public static readonly DEFAULT_BATCH_SIZE = 1000;

  /**
   * Archives and prunes audit logs for a single tenant older than retentionDays (default 90).
   * Ensures data is safely written to compressed cold storage before deleting from primary DB.
   */
  static async archiveTenantAuditLogs(
    tenantId: string,
    options: ArchivalOptions = {},
    db: PrismaClient = defaultPrisma,
  ): Promise<TenantArchivalResult> {
    const startTime = Date.now();
    const retentionDays =
      options.retentionDays ??
      (process.env.AUDIT_LOG_RETENTION_DAYS
        ? parseInt(process.env.AUDIT_LOG_RETENTION_DAYS, 10)
        : this.DEFAULT_RETENTION_DAYS);
    const batchSize = options.batchSize ?? this.DEFAULT_BATCH_SIZE;
    const dryRun = options.dryRun ?? false;

    const cutoffDate = new Date(
      Date.now() - retentionDays * 24 * 60 * 60 * 1000,
    );

    let archivedCount = 0;
    let prunedCount = 0;
    let totalBytesCompressed = 0;
    const archiveFiles: string[] = [];
    let hasMore = true;

    while (hasMore) {
      // Fetch batch of audit logs older than cutoff date
      const logs = await db.systemAuditLog.findMany({
        where: {
          tenantId,
          createdAt: {
            lt: cutoffDate,
          },
        },
        orderBy: {
          createdAt: "asc",
        },
        take: batchSize,
      });

      if (logs.length === 0) {
        hasMore = false;
        break;
      }

      const logIds = logs.map((l) => l.id);
      const oldestRecordDate = logs[0]?.createdAt.toISOString() ?? "";
      const newestRecordDate =
        logs[logs.length - 1]?.createdAt.toISOString() ?? "";

      if (dryRun) {
        archivedCount += logs.length;
        prunedCount += logs.length;
        // In dry run, process only the first preview batch or count total
        const remainingCount = await db.systemAuditLog.count({
          where: {
            tenantId,
            createdAt: { lt: cutoffDate },
          },
        });
        archivedCount = remainingCount;
        prunedCount = remainingCount;
        hasMore = false;
        break;
      }

      // Package payload with full fidelity audit metadata
      const archivePayload = {
        version: "1.0",
        tenantId,
        retentionDays,
        cutoffDate: cutoffDate.toISOString(),
        archivedAt: new Date().toISOString(),
        batchCount: logs.length,
        timeSpan: {
          oldest: oldestRecordDate,
          newest: newestRecordDate,
        },
        records: logs.map((log) => ({
          id: log.id,
          tenantId: log.tenantId,
          userId: log.userId,
          action: log.action,
          model: log.model,
          recordId: log.recordId,
          oldData: log.oldData,
          newData: log.newData,
          createdAt: log.createdAt.toISOString(),
        })),
      };

      // Gzip compress the JSON payload
      const uncompressedJson = JSON.stringify(archivePayload);
      const compressedBuffer = await gzip(
        Buffer.from(uncompressedJson, "utf8"),
      );

      // Partition archive path: archives/audit/{tenantId}/{year}/{month}/...
      const now = new Date();
      const year = now.getUTCFullYear();
      const month = String(now.getUTCMonth() + 1).padStart(2, "0");
      const timestamp = now.getTime();
      const fileName = `audit_${tenantId}_${timestamp}_batch${archiveFiles.length + 1}.json.gz`;
      const relativePath = `archives/audit/${tenantId}/${year}/${month}/${fileName}`;

      // Write archive to storage
      const saveResult = await storageService.saveArchiveBuffer(
        relativePath,
        compressedBuffer,
      );

      // Verify file exists on storage before database deletion
      const fileExists = await storageService.fileExists(
        saveResult.storagePath,
      );
      if (!fileExists || saveResult.sizeBytes === 0) {
        throw new Error(
          `ARCHIVAL_STORAGE_VERIFICATION_FAILED: Archive file ${saveResult.storagePath} was not verified on storage. Aborting deletion.`,
        );
      }

      archiveFiles.push(saveResult.storagePath);
      totalBytesCompressed += saveResult.sizeBytes;
      archivedCount += logs.length;

      // Safely delete verified archived records using exact IDs and tenantId scope
      const deleteResult = await db.systemAuditLog.deleteMany({
        where: {
          id: { in: logIds },
          tenantId,
        },
      });

      prunedCount += deleteResult.count;

      logger.info(
        {
          tenantId,
          batchArchived: logs.length,
          batchPruned: deleteResult.count,
          archivePath: saveResult.storagePath,
          compressedBytes: saveResult.sizeBytes,
        },
        "[AuditArchival] Successfully archived and pruned audit batch",
      );

      // If fetched less than batchSize, we've exhausted records
      if (logs.length < batchSize) {
        hasMore = false;
        break;
      }
    }

    const durationMs = Date.now() - startTime;
    return {
      tenantId,
      cutoffDate,
      archivedCount,
      prunedCount,
      dryRun,
      archiveFiles,
      totalBytesCompressed,
      durationMs,
    };
  }

  /**
   * Executes audit archival across all tenants in the system.
   * Processes each tenant in isolated error boundaries.
   */
  static async archiveAllTenantsAuditLogs(
    db: PrismaClient = defaultPrisma,
    options: ArchivalOptions = {},
  ): Promise<GlobalArchivalSummary> {
    const startTime = Date.now();
    const tenants = await db.tenant.findMany({
      select: { id: true },
    });

    const concurrency = Math.max(
      1,
      options.concurrency ??
        (process.env.AUDIT_ARCHIVAL_CONCURRENCY
          ? parseInt(process.env.AUDIT_ARCHIVAL_CONCURRENCY, 10)
          : 4),
    );

    const results: TenantArchivalResult[] = [];
    let failedTenants = 0;
    let totalArchived = 0;
    let totalPruned = 0;
    let totalBytesCompressed = 0;

    await pLimitMap(tenants, concurrency, async (tenant) => {
      try {
        const result = await this.archiveTenantAuditLogs(
          tenant.id,
          options,
          db,
        );
        results.push(result);
        totalArchived += result.archivedCount;
        totalPruned += result.prunedCount;
        totalBytesCompressed += result.totalBytesCompressed;
      } catch (err) {
        failedTenants++;
        logger.error(
          { err, tenantId: tenant.id },
          "[AuditArchival] Failed to archive audit logs for tenant",
        );
      }
    });

    const durationMs = Date.now() - startTime;
    const summary: GlobalArchivalSummary = {
      totalTenants: tenants.length,
      processedTenants: tenants.length - failedTenants,
      failedTenants,
      totalArchived,
      totalPruned,
      totalBytesCompressed,
      dryRun: options.dryRun ?? false,
      durationMs,
      results,
    };

    logger.info(
      {
        totalTenants: summary.totalTenants,
        processedTenants: summary.processedTenants,
        failedTenants: summary.failedTenants,
        totalArchived: summary.totalArchived,
        totalPruned: summary.totalPruned,
        totalBytesCompressed: summary.totalBytesCompressed,
        concurrency,
        dryRun: summary.dryRun,
        durationMs,
      },
      `[AuditArchival] Global audit log archival completed across ${tenants.length} tenants (${summary.processedTenants} succeeded, ${summary.failedTenants} failed) in ${durationMs}ms`,
    );

    return summary;
  }
}
