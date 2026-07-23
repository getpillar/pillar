// ESLint disabled for Prisma generic client parameter
import type { Prisma } from "@pillar/database";

/**
 * Generates an atomic sequential number for a given scope and entity type.
 * Ensures that under concurrent load, no two requests receive the same number.
 *
 * @param tx The Prisma transaction client
 * @param scopeId The projectId or tenantId (whichever the sequence is scoped to)
 * @param entityType A string representing the entity (e.g., "RFI", "PO", "CHECK_RUN")
 * @param prefix An optional prefix to prepend to the number (e.g., "RFI")
 * @param padCount Number of digits to pad with zeros (default: 3)
 * @returns The formatted sequence string (e.g., "RFI-001" or "001")
 */
export async function generateSequence(
  tx: Prisma.TransactionClient,
  scopeId: string,
  entityType: string,
  prefix: string = "",
  padCount: number = 3,
): Promise<string> {
  const record = await tx.autoSequence.upsert({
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

  const numString = record.seq.toString().padStart(padCount, "0");
  return prefix ? `${prefix}-${numString}` : numString;
}
