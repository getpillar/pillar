import {
  basePrisma,
  isCurrentKeyVersion,
  rotateEncryptedField,
} from "@pillar/database";
import { securityConfig } from "@pillar/config";

/**
 * Re-encrypts `ErpConnection` encrypted fields from legacy or previous key versions
 * to the active `CRYPTO_KEY_VERSION` (`ENCRYPTION_KEY`).
 *
 * Usage:
 *   pnpm exec tsx scripts/rotate-encryption-key.ts --dry-run
 *   pnpm exec tsx scripts/rotate-encryption-key.ts
 */
export async function rotateErpConnectionKeys(options?: {
  dryRun?: boolean;
}): Promise<{ scanned: number; rotated: number }> {
  const dryRun = options?.dryRun ?? false;
  if (!securityConfig.encryptionKey) {
    throw new Error("ENCRYPTION_KEY must be configured to rotate keys");
  }

  // Use basePrisma with explicit bypass_rls transaction so all tenants' connections
  // are rotated cleanly without tripping the tenant middleware or decryption middleware.
  return basePrisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true);`;

    const connections = await tx.erpConnection.findMany({
      select: {
        id: true,
        credentials: true,
        refreshToken: true,
        webhookSecret: true,
      },
    });

    let rotated = 0;

    for (const conn of connections) {
      const updates: {
        credentials?: string;
        refreshToken?: string;
        webhookSecret?: string;
      } = {};

      if (conn.credentials && !isCurrentKeyVersion(conn.credentials)) {
        updates.credentials = rotateEncryptedField(conn.credentials);
      }
      if (conn.refreshToken && !isCurrentKeyVersion(conn.refreshToken)) {
        updates.refreshToken = rotateEncryptedField(conn.refreshToken);
      }
      if (conn.webhookSecret && !isCurrentKeyVersion(conn.webhookSecret)) {
        updates.webhookSecret = rotateEncryptedField(conn.webhookSecret);
      }

      if (Object.keys(updates).length > 0) {
        rotated += 1;
        if (!dryRun) {
          await tx.erpConnection.update({
            where: { id: conn.id },
            data: updates,
          });
        }
      }
    }

    return { scanned: connections.length, rotated };
  });
}

const isCliEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1]?.includes("rotate-encryption-key");

if (isCliEntrypoint) {
  const dryRun = process.argv.includes("--dry-run");
  rotateErpConnectionKeys({ dryRun })
    .then((summary) => {
      console.log(
        `[KeyRotation] Completed (dryRun=${dryRun}, targetVersion=${securityConfig.encryptionKeyVersion}): scanned=${summary.scanned}, rotated=${summary.rotated}`,
      );
    })
    .catch((err) => {
      console.error("[KeyRotation] Failed:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await basePrisma.$disconnect();
    });
}
