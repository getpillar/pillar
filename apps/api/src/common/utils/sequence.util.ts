import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@pillar/database";

type DbClient = Prisma.TransactionClient | PrismaClient;

interface SequenceRow {
  seq: number;
}

/**
 * Parses any numeric representation (number, bigint, or numeric string) into a safe JavaScript number.
 */
function parseSeqNumber(value: unknown): number | null {
  if (typeof value === "number" && !Number.isNaN(value)) {
    return value;
  }
  if (typeof value === "bigint") {
    return Number(value);
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return null;
}

/**
 * Checks if a database error is a transient concurrency collision (e.g. PostgreSQL deadlock 40P01
 * or serialization failure 40001) that should be retried with exponential backoff.
 */
function isTransientConcurrencyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  return (
    err.code === "40P01" || // deadlock_detected
    err.code === "40001" || // serialization_failure
    err.code === "P2034" || // Prisma transaction conflict
    (typeof err.message === "string" &&
      (err.message.includes("deadlock detected") ||
        err.message.includes("could not serialize access") ||
        err.message.includes("transaction conflict")))
  );
}

/**
 * Atomically increments or initializes the sequence counter for a given scope and entity type
 * using PostgreSQL ON CONFLICT DO UPDATE ... RETURNING "seq".
 *
 * This guarantees row-level serialization in PostgreSQL, preventing race conditions,
 * duplicate numbers, and P2002 unique constraint collisions under high concurrent load.
 */
async function fetchNextSequence(
  tx: DbClient,
  scopeId: string,
  entityType: string,
): Promise<number> {
  const maxRetries = 3;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // If $queryRaw is available on the client (PostgreSQL production & integration runtime)
      if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === "function") {
        const id = randomUUID();
        const rows = await tx.$queryRaw<SequenceRow[]>`
          INSERT INTO "auto_sequences" ("id", "scopeId", "entityType", "seq", "deletedAt")
          VALUES (${id}, ${scopeId}, ${entityType}, 1, NULL)
          ON CONFLICT ("scopeId", "entityType") WHERE "deletedAt" IS NULL
          DO UPDATE SET "seq" = "auto_sequences"."seq" + 1, "deletedAt" = NULL
          RETURNING "seq"
        `;

        if (rows && rows.length > 0) {
          const parsed = parseSeqNumber(rows[0]?.seq);
          if (parsed !== null) {
            return parsed;
          }
        }
      }

      // Graceful fallback for mock environments where $queryRaw is not mocked
      if (
        "autoSequence" in tx &&
        typeof (tx as { autoSequence: { upsert: unknown } }).autoSequence
          ?.upsert === "function"
      ) {
        const record = await (
          tx as unknown as {
            autoSequence: {
              upsert: (args: unknown) => Promise<{ seq: number | bigint }>;
            };
          }
        ).autoSequence.upsert({
          where: {
            scopeId_entityType: {
              scopeId,
              entityType,
            },
          },
          update: {
            seq: { increment: 1 },
            deletedAt: null,
          },
          create: {
            scopeId,
            entityType,
            seq: 1,
          },
        });

        const parsed = parseSeqNumber(record.seq);
        if (parsed !== null) {
          return parsed;
        }
      }

      throw new Error(
        `Unable to generate sequence for ${entityType} in scope ${scopeId}: db client has neither $queryRaw nor autoSequence.upsert`,
      );
    } catch (error) {
      if (attempt < maxRetries && isTransientConcurrencyError(error)) {
        // Exponential backoff with jitter: 10ms - 40ms
        const delay = Math.floor(Math.random() * 20) + attempt * 10;
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }

  throw new Error(
    `Failed to generate sequence for ${entityType} in scope ${scopeId} after ${maxRetries} attempts`,
  );
}

/**
 * Generates an atomic sequential number for a given scope and entity type.
 * Ensures that under concurrent load, no two requests receive the same number.
 *
 * @param tx The Prisma transaction client or PrismaClient
 * @param scopeId The projectId or tenantId (whichever the sequence is scoped to)
 * @param entityType A string representing the entity (e.g., "RFI", "PO", "CHANGE_ORDER", "INSPECTION")
 * @param prefix An optional prefix to prepend to the number (e.g., "CO", "RFI", "INS")
 * @param padCount Number of digits to pad with zeros (default: 3)
 * @returns The formatted sequence string (e.g., "CO-001" or "001")
 */
export async function generateSequence(
  tx: DbClient,
  scopeId: string,
  entityType: string,
  prefix: string = "",
  padCount: number = 3,
): Promise<string> {
  const seq = await fetchNextSequence(tx, scopeId, entityType);
  const numString = seq.toString().padStart(padCount, "0");
  return prefix ? `${prefix}-${numString}` : numString;
}

/**
 * Generates an atomic integer sequential number for a given scope and entity type.
 * Useful for entities that use raw integer sequence numbers (e.g. PaymentApplication.applicationNumber).
 *
 * @param tx The Prisma transaction client or PrismaClient
 * @param scopeId The projectId or tenantId
 * @param entityType A string representing the entity (e.g. "PAYMENT_APP")
 * @returns The raw sequential integer (e.g., 1, 2, 3...)
 */
export async function generateSequenceInt(
  tx: DbClient,
  scopeId: string,
  entityType: string,
): Promise<number> {
  return fetchNextSequence(tx, scopeId, entityType);
}
