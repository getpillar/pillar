import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@pillar/database";

type DbClient = Prisma.TransactionClient | PrismaClient;

interface SequenceRow {
  seq: number;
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
  // If $queryRaw is available on the client (PostgreSQL production & integration runtime)
  if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === "function") {
    const id = randomUUID();
    const rows = await tx.$queryRaw<SequenceRow[]>`
      INSERT INTO "auto_sequences" ("id", "scopeId", "entityType", "seq", "deletedAt")
      VALUES (${id}, ${scopeId}, ${entityType}, 1, NULL)
      ON CONFLICT ("scopeId", "entityType")
      DO UPDATE SET "seq" = "auto_sequences"."seq" + 1
      RETURNING "seq"
    `;

    if (rows && rows.length > 0 && typeof rows[0]?.seq === "number") {
      return Number(rows[0].seq);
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
          upsert: (args: unknown) => Promise<{ seq: number }>;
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
      },
      create: {
        scopeId,
        entityType,
        seq: 1,
      },
    });

    return Number(record.seq);
  }

  throw new Error(
    `Unable to generate sequence for ${entityType} in scope ${scopeId}: db client has neither $queryRaw nor autoSequence.upsert`,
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
