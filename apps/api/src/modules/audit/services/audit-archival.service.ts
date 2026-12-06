import crypto from "node:crypto";
import zlib from "node:zlib";
import { promisify } from "node:util";
import type { PrismaClient } from "@pillar/database";
import { prisma as defaultPrisma } from "@pillar/database";
import { auditConfig } from "@pillar/config";
import { storageService } from "@/common/services/storage.service.js";
import { logger } from "@/common/logger.js";
import { pLimitMap } from "@/common/utils/async.util.js";

const gzip = promisify(zlib.gzip);

export interface ArchivalOptions {
  retentionDays?: number;
  wormRetentionDays?: number;
  wormLockMode?: "GOVERNANCE" | "COMPLIANCE";
  wormEnabled?: boolean;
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
  wormEnabled: boolean;
  wormLockMode?: "GOVERNANCE" | "COMPLIANCE";
  wormRetainUntilDate?: Date;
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
  public static readonly DEFAULT_WORM_RETENTION_DAYS = 2555; // 7 years financial retention
  public static readonly DEFAULT_BATCH_SIZE = 1000;

  /**
   * Archives and prunes audit logs for a single tenant older than retentionDays (default 90).
   * Packages hash-chain metadata, writes compressed cold archive with optional S3 Object Lock (WORM),
   * verifies storage existence, and authorizes trigger-guarded deletion inside a transaction.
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
    const wormEnabled = options.wormEnabled ?? auditConfig.wormEnabled;
    const wormLockMode = options.wormLockMode ?? auditConfig.wormLockMode;
    const wormRetentionDays = Math.max(
      retentionDays,
      options.wormRetentionDays ??
        auditConfig.wormRetentionDays ??
        this.DEFAULT_WORM_RETENTION_DAYS,
    );
    const wormRetainUntilDate = wormEnabled
      ? new Date(Date.now() + wormRetentionDays * 24 * 60 * 60 * 1000)
      : undefined;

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
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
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

      const firstRecord = logs[0] as (typeof logs)[number] & {
        prevHash?: string | null;
        entryHash?: string | null;
      };
      const lastRecord = logs[logs.length - 1] as (typeof logs)[number] & {
        prevHash?: string | null;
        entryHash?: string | null;
      };

      // Package payload with full fidelity audit + hash-chain metadata
      const archivePayload = {
        version: "1.1",
        tenantId,
        retentionDays,
        cutoffDate: cutoffDate.toISOString(),
        archivedAt: new Date().toISOString(),
        batchCount: logs.length,
        timeSpan: {
          oldest: oldestRecordDate,
          newest: newestRecordDate,
        },
        chainRange: {
          startPrevHash: firstRecord?.prevHash ?? null,
          endEntryHash: lastRecord?.entryHash ?? null,
        },
        wormPolicy: wormEnabled
          ? {
              mode: wormLockMode,
              retentionDays: wormRetentionDays,
              retainUntilDate: wormRetainUntilDate?.toISOString(),
            }
          : null,
        records: logs.map((log) => {
          const typedLog = log as typeof log & {
            prevHash?: string | null;
            entryHash?: string | null;
          };
          return {
            id: log.id,
            tenantId: log.tenantId,
            userId: log.userId,
            action: log.action,
            model: log.model,
            recordId: log.recordId,
            oldData: log.oldData,
            newData: log.newData,
            prevHash: typedLog.prevHash ?? null,
            entryHash: typedLog.entryHash ?? null,
            createdAt: log.createdAt.toISOString(),
          };
        }),
      };

      // Gzip compress the JSON payload and compute integrity digest
      const uncompressedJson = JSON.stringify(archivePayload);
      const compressedBuffer = await gzip(
        Buffer.from(uncompressedJson, "utf8"),
      );
      const sha256Base64 = crypto
        .createHash("sha256")
        .update(compressedBuffer)
        .digest("base64");

      // Partition archive path: archives/audit/{tenantId}/{year}/{month}/...
      const now = new Date();
      const year = now.getUTCFullYear();
      const month = String(now.getUTCMonth() + 1).padStart(2, "0");
      const timestamp = now.getTime();
      const fileName = `audit_${tenantId}_${timestamp}_batch${archiveFiles.length + 1}.json.gz`;
      const relativePath = `archives/audit/${tenantId}/${year}/${month}/${fileName}`;

      // Write archive to storage with WORM / SHA-256 options when enabled
      const saveResult = await storageService.saveArchiveBuffer(
        relativePath,
        compressedBuffer,
        "application/gzip",
        {
          sha256Base64,
          ...(wormEnabled && wormRetainUntilDate
            ? {
                objectLockMode: wormLockMode,
                objectLockRetainUntilDate: wormRetainUntilDate,
              }
            : {}),
        },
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

      // Safely delete verified archived records inside an archival-authorized transaction
      // so the PostgreSQL append-only immutability trigger permits only verified pruning.
      let deletedCount = 0;
      if (typeof db.$transaction === "function") {
        const deleteResult = await db.$transaction(async (tx) => {
          if (typeof tx.$executeRaw === "function") {
            await tx.$executeRaw`SELECT set_config('app.audit_archival_prune', 'on', true);`;
          }
          return tx.systemAuditLog.deleteMany({
            where: {
              id: { in: logIds },
              tenantId,
            },
          });
        });
        deletedCount = deleteResult.count;
      } else {
        const deleteResult = await db.systemAuditLog.deleteMany({
          where: {
            id: { in: logIds },
            tenantId,
          },
        });
        deletedCount = deleteResult.count;
      }

      prunedCount += deletedCount;

      logger.info(
        {
          tenantId,
          batchArchived: logs.length,
          batchPruned: deletedCount,
          archivePath: saveResult.storagePath,
          compressedBytes: saveResult.sizeBytes,
          wormEnabled,
          wormLockMode: wormEnabled ? wormLockMode : undefined,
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
      wormEnabled,
      ...(wormEnabled ? { wormLockMode, wormRetainUntilDate } : {}),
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
