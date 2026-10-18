import type { PrismaClient } from "@pillar/database";
import { createErpAdapter } from "@/modules/erp/adapters/adapter-factory.js";

export class ErpSyncEngine {
  constructor(private prisma: PrismaClient) {}

  async syncConnection(connectionId: string, tenantId?: string): Promise<void> {
    const connection = await this.prisma.erpConnection.findFirst({
      where: {
        id: connectionId,
        ...(tenantId ? { tenantId } : {}),
        deletedAt: null,
      },
    });

    if (!connection) {
      throw new Error(`Connection ${connectionId} not found`);
    }

    const adapter = createErpAdapter(connection);

    // Log start
    const syncLog = await this.prisma.erpSyncLog.create({
      data: {
        tenantId: connection.tenantId,
        erpConnectionId: connection.id,
        syncType: "manual",
        direction: "push",
        entityType: "expense",
        status: "in_progress",
      },
    });

    try {
      // Mock logic: test connection and get chart of accounts
      await adapter.testConnection();
      await adapter.getChartOfAccounts();

      await this.prisma.erpSyncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "success",
          completedAt: new Date(),
        },
      });

      await this.prisma.erpConnection.update({
        where: { id: connection.id },
        data: {
          lastSyncAt: new Date(),
          lastSyncStatus: "success",
          lastSyncItemCount: 1,
          lastSyncErrorCount: 0,
        },
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      await this.prisma.erpSyncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "failed",
          errorMessage,
          completedAt: new Date(),
        },
      });

      await this.prisma.erpConnection.update({
        where: { id: connection.id },
        data: {
          lastSyncAt: new Date(),
          lastSyncStatus: "failed",
          lastSyncErrorCount: 1,
        },
      });

      throw err;
    }
  }
}
