import type { Prisma, PrismaClient } from "@pillar/database";

type DbClient = Prisma.TransactionClient | PrismaClient;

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

  return record.seq;
}
