import { PrismaClient } from "@prisma/client";
import { encryptField } from "../src/crypto.js";

const prisma = new PrismaClient();

async function migrate() {
  console.log("Starting ERP credentials encryption migration...");
  const connections = await prisma.erpConnection.findMany();
  let migratedCount = 0;

  for (const conn of connections) {
    const dataToUpdate: any = {};
    let needsUpdate = false;

    if (conn.credentials && !conn.credentials.startsWith("aes256gcm:")) {
      dataToUpdate.credentials = encryptField(conn.credentials);
      needsUpdate = true;
    }

    if (conn.refreshToken && !conn.refreshToken.startsWith("aes256gcm:")) {
      dataToUpdate.refreshToken = encryptField(conn.refreshToken);
      needsUpdate = true;
    }

    if (conn.webhookSecret && !conn.webhookSecret.startsWith("aes256gcm:")) {
      dataToUpdate.webhookSecret = encryptField(conn.webhookSecret);
      needsUpdate = true;
    }

    if (needsUpdate) {
      await prisma.erpConnection.update({
        where: { id: conn.id },
        data: dataToUpdate,
      });
      migratedCount++;
    }
  }

  console.log(
    `Migration complete. Migrated ${migratedCount} ERP connection records.`,
  );
  await prisma.$disconnect();
}

migrate().catch(async (e) => {
  console.error("Migration failed:", e);
  await prisma.$disconnect();
  process.exit(1);
});
