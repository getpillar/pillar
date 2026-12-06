import crypto from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

export const GENESIS_AUDIT_HASH = "0".repeat(64);

export interface AuditHashInput {
  id: string;
  tenantId: string;
  userId: string | null;
  action: string;
  model: string;
  recordId: string;
  oldData: unknown;
  newData: unknown;
  prevHash: string;
  createdAt: string | Date;
}

export interface AuditChainRecord {
  id: string;
  tenantId: string;
  userId: string | null;
  action: string;
  model: string;
  recordId: string;
  oldData: unknown;
  newData: unknown;
  prevHash?: string | null;
  entryHash?: string | null;
  createdAt: string | Date;
}

export interface AuditChainVerificationResult {
  tenantId: string;
  valid: boolean;
  checkedCount: number;
  hashedCount: number;
  unhashedLegacyCount: number;
  brokenAtLogId?: string;
  reason?: string;
}

export interface AuditLogWriterClient {
  $executeRaw?: (
    query: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<unknown>;
  systemAuditLog?: {
    findFirst?: (args: {
      where: { tenantId: string };
      orderBy: Array<{ createdAt?: "asc" | "desc"; id?: "asc" | "desc" }>;
      select: { entryHash: true };
    }) => Promise<{ entryHash: string | null } | null>;
    create: (args: {
      data: {
        id: string;
        tenantId: string;
        userId: string | null;
        action: string;
        model: string;
        recordId: string;
        oldData?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
        newData?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
        prevHash: string;
        entryHash: string;
        createdAt: Date;
      };
    }) => Promise<unknown>;
  };
}

/**
 * Recursively normalizes JSON values with sorted object keys so SHA-256 hashes
 * remain deterministic across PostgreSQL JSONB storage and round-trip reads.
 */
export function canonicalizeAuditJson(value: unknown): unknown {
  if (value === undefined || value === null) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeAuditJson(item));
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.toJSON === "function") {
      return canonicalizeAuditJson(
        (record as { toJSON: () => unknown }).toJSON(),
      );
    }
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      // eslint-disable-next-line security/detect-object-injection
      const prop = record[key];
      if (prop !== undefined) {
        // eslint-disable-next-line security/detect-object-injection
        sorted[key] = canonicalizeAuditJson(prop);
      }
    }
    return sorted;
  }
  return value;
}

export function canonicalStringify(value: unknown): string {
  return JSON.stringify(canonicalizeAuditJson(value));
}

export function computeAuditEntryHash(input: AuditHashInput): string {
  const payload = canonicalStringify({
    id: input.id,
    tenantId: input.tenantId,
    userId: input.userId ?? null,
    action: input.action,
    model: input.model,
    recordId: input.recordId,
    oldData: input.oldData ?? null,
    newData: input.newData ?? null,
    prevHash: input.prevHash,
    createdAt: new Date(input.createdAt).toISOString(),
  });
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

function toJsonColumnValue(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return canonicalizeAuditJson(value) as Prisma.InputJsonValue;
}

/**
 * Appends a tamper-evident audit entry to `system_audit_logs` within the active
 * transaction (or Prisma client), serialized per tenant via PostgreSQL advisory lock.
 */
export async function appendTamperEvidentAuditLog(
  client: Prisma.TransactionClient | PrismaClient | AuditLogWriterClient,
  entry: {
    id?: string;
    tenantId: string;
    userId?: string | null;
    action: string;
    model: string;
    recordId: string;
    oldData?: unknown;
    newData?: unknown;
    createdAt?: Date;
  },
): Promise<{
  id: string;
  prevHash: string;
  entryHash: string;
  createdAt: Date;
}> {
  const writer = client as AuditLogWriterClient;
  if (
    !writer.systemAuditLog ||
    typeof writer.systemAuditLog.create !== "function"
  ) {
    throw new Error("AuditLogWriterClient missing systemAuditLog.create");
  }

  if (typeof writer.$executeRaw === "function") {
    await writer.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('audit:' || ${entry.tenantId}));`;
  }

  let prevHash = GENESIS_AUDIT_HASH;
  if (typeof writer.systemAuditLog.findFirst === "function") {
    const latest = await writer.systemAuditLog.findFirst({
      where: { tenantId: entry.tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { entryHash: true },
    });
    if (latest?.entryHash) {
      prevHash = latest.entryHash;
    }
  }

  const id = entry.id ?? crypto.randomUUID();
  const createdAt = entry.createdAt ?? new Date();
  const normalizedOld = entry.oldData
    ? canonicalizeAuditJson(entry.oldData)
    : null;
  const normalizedNew = entry.newData
    ? canonicalizeAuditJson(entry.newData)
    : null;

  const entryHash = computeAuditEntryHash({
    id,
    tenantId: entry.tenantId,
    userId: entry.userId ?? null,
    action: entry.action,
    model: entry.model,
    recordId: entry.recordId,
    oldData: normalizedOld,
    newData: normalizedNew,
    prevHash,
    createdAt,
  });

  await writer.systemAuditLog.create({
    data: {
      id,
      tenantId: entry.tenantId,
      userId: entry.userId ?? null,
      action: entry.action,
      model: entry.model,
      recordId: entry.recordId,
      oldData: toJsonColumnValue(normalizedOld),
      newData: toJsonColumnValue(normalizedNew),
      prevHash,
      entryHash,
      createdAt,
    },
  });

  return { id, prevHash, entryHash, createdAt };
}

/**
 * Verifies hash-chain continuity across chronologically ordered audit records.
 * Tolerates leading unhashed legacy rows created prior to SEC-09 migration,
 * but rejects any unhashed row after a hashed chain begins or any hash mismatch.
 */
export function verifyAuditHashChain(
  tenantId: string,
  records: readonly AuditChainRecord[],
  options?: { expectedInitialPrevHash?: string },
): AuditChainVerificationResult {
  let unhashedLegacyCount = 0;
  let hashedCount = 0;
  let expectedPrevHash: string | undefined = options?.expectedInitialPrevHash;

  for (const record of records) {
    if (!record.entryHash) {
      if (hashedCount > 0) {
        return {
          tenantId,
          valid: false,
          checkedCount: records.length,
          hashedCount,
          unhashedLegacyCount,
          brokenAtLogId: record.id,
          reason: "Unhashed audit record found after hash chain began",
        };
      }
      unhashedLegacyCount += 1;
      continue;
    }

    const recordPrevHash = record.prevHash ?? GENESIS_AUDIT_HASH;
    if (expectedPrevHash !== undefined && recordPrevHash !== expectedPrevHash) {
      return {
        tenantId,
        valid: false,
        checkedCount: records.length,
        hashedCount,
        unhashedLegacyCount,
        brokenAtLogId: record.id,
        reason: `prevHash mismatch: expected ${expectedPrevHash}, got ${recordPrevHash}`,
      };
    }

    const recomputed = computeAuditEntryHash({
      id: record.id,
      tenantId: record.tenantId,
      userId: record.userId ?? null,
      action: record.action,
      model: record.model,
      recordId: record.recordId,
      oldData: record.oldData ?? null,
      newData: record.newData ?? null,
      prevHash: recordPrevHash,
      createdAt: record.createdAt,
    });

    if (recomputed !== record.entryHash) {
      return {
        tenantId,
        valid: false,
        checkedCount: records.length,
        hashedCount,
        unhashedLegacyCount,
        brokenAtLogId: record.id,
        reason: "entryHash digest mismatch (record payload tampered)",
      };
    }

    hashedCount += 1;
    expectedPrevHash = record.entryHash;
  }

  return {
    tenantId,
    valid: true,
    checkedCount: records.length,
    hashedCount,
    unhashedLegacyCount,
  };
}
