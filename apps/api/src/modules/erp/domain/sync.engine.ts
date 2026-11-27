import type { PrismaClient, Prisma } from "@pillar/database";
import { createErpAdapter } from "@/modules/erp/adapters/adapter-factory.js";
import { logger } from "@/common/logger.js";

export interface SyncConnectionOptions {
  syncType?: "manual" | "scheduled" | "webhook" | "retry";
  direction?: "push" | "pull" | "bidirectional";
  syncExpenses?: boolean;
  syncPurchaseOrders?: boolean;
  syncAccounts?: boolean;
  batchSize?: number;
}

export interface SyncResult {
  success: boolean;
  itemCount: number;
  errorCount: number;
  errors: string[];
  durationMs: number;
}

export class ErpSyncEngine {
  constructor(private prisma: PrismaClient) {}

  async syncConnection(
    connectionId: string,
    tenantId?: string,
    options?: SyncConnectionOptions,
  ): Promise<SyncResult> {
    const startTime = Date.now();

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

    const adapter = createErpAdapter(connection, this.prisma);

    const config = (
      typeof connection.syncConfig === "object" &&
      connection.syncConfig !== null
        ? connection.syncConfig
        : {}
    ) as {
      syncExpenses?: boolean;
      syncPurchaseOrders?: boolean;
      syncBudgetItems?: boolean;
      syncDirection?: "push" | "pull" | "bidirectional";
    };

    const direction =
      options?.direction || config.syncDirection || "bidirectional";
    const shouldSyncExpenses =
      options?.syncExpenses ?? config.syncExpenses ?? true;
    const shouldSyncPOs =
      options?.syncPurchaseOrders ?? config.syncPurchaseOrders ?? true;
    const shouldSyncAccounts = options?.syncAccounts ?? true;
    const batchSize = options?.batchSize || 50;

    // Log start of manual / batch sync
    const syncLog = await this.prisma.erpSyncLog.create({
      data: {
        tenantId: connection.tenantId,
        erpConnectionId: connection.id,
        syncType: options?.syncType || "manual",
        direction: direction === "bidirectional" ? "push" : direction,
        entityType: "batch_sync",
        status: "in_progress",
        startedAt: new Date(),
      },
    });

    let totalSyncedItems = 0;
    let totalErrorCount = 0;
    const syncErrors: string[] = [];
    const syncDetails: Record<string, unknown> = {};

    try {
      // 1. Refresh auth credentials if supported and needed
      if (typeof adapter.refreshAuth === "function") {
        try {
          await adapter.refreshAuth();
        } catch (authErr) {
          logger.warn(
            { authErr, connectionId: connection.id },
            "[ErpSyncEngine] Pre-sync auth refresh warning",
          );
        }
      }

      // 2. Validate live connectivity
      const isConnected = await adapter.testConnection();
      if (!isConnected) {
        throw new Error("ERP provider connection test returned false");
      }

      // 3. Sync Chart of Accounts
      if (
        shouldSyncAccounts &&
        typeof adapter.getChartOfAccounts === "function"
      ) {
        try {
          const accounts = await adapter.getChartOfAccounts();
          syncDetails.chartOfAccountsCount = accounts.length;
          totalSyncedItems += accounts.length > 0 ? 1 : 0;
        } catch (chartErr) {
          totalErrorCount++;
          const msg =
            chartErr instanceof Error
              ? chartErr.message
              : "Failed to fetch chart of accounts";
          syncErrors.push(`Chart of Accounts: ${msg}`);
          logger.warn(
            { chartErr, connectionId: connection.id },
            "[ErpSyncEngine] Chart of accounts sync failed",
          );
        }
      }

      // 4. Sync Expenses
      if (shouldSyncExpenses) {
        // Push un-synced expenses to ERP
        if (
          (direction === "push" || direction === "bidirectional") &&
          typeof adapter.pushExpense === "function"
        ) {
          const existingExpenseMappings =
            await this.prisma.erpEntityMapping.findMany({
              where: {
                tenantId: connection.tenantId,
                erpConnectionId: connection.id,
                entityType: "expense",
                deletedAt: null,
              },
              select: { internalId: true },
            });

          const mappedExpenseIds = new Set(
            existingExpenseMappings.map((m) => m.internalId),
          );

          const expensesToPush = await this.prisma.expense.findMany({
            where: {
              tenantId: connection.tenantId,
              deletedAt: null,
              id: { notIn: Array.from(mappedExpenseIds) },
            },
            take: batchSize,
            orderBy: { createdAt: "desc" },
          });

          for (const exp of expensesToPush) {
            try {
              const externalId = await adapter.pushExpense(exp);
              await this.prisma.erpEntityMapping.create({
                data: {
                  tenantId: connection.tenantId,
                  erpConnectionId: connection.id,
                  entityType: "expense",
                  internalId: exp.id,
                  externalId,
                  externalRef:
                    exp.vendor ||
                    (exp.description
                      ? exp.description.slice(0, 50)
                      : "Expense"),
                  lastSyncedAt: new Date(),
                },
              });
              totalSyncedItems++;
            } catch (expErr) {
              totalErrorCount++;
              const msg =
                expErr instanceof Error
                  ? expErr.message
                  : "Expense push failed";
              syncErrors.push(`Expense ${exp.id}: ${msg}`);
            }
          }
        }

        // Pull expenses from ERP
        if (
          (direction === "pull" || direction === "bidirectional") &&
          typeof adapter.pullExpenses === "function"
        ) {
          const since =
            connection.lastSyncAt ||
            new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
          try {
            const pulledExpenses = await adapter.pullExpenses(since);
            totalSyncedItems += pulledExpenses.length;
          } catch (pullErr) {
            totalErrorCount++;
            const msg =
              pullErr instanceof Error
                ? pullErr.message
                : "Failed to pull expenses";
            syncErrors.push(`Pull Expenses: ${msg}`);
          }
        }
      }

      // 5. Sync Purchase Orders
      if (shouldSyncPOs) {
        // Push un-synced purchase orders to ERP
        if (
          (direction === "push" || direction === "bidirectional") &&
          typeof adapter.pushPurchaseOrder === "function"
        ) {
          const existingPoMappings =
            await this.prisma.erpEntityMapping.findMany({
              where: {
                tenantId: connection.tenantId,
                erpConnectionId: connection.id,
                entityType: "purchase_order",
                deletedAt: null,
              },
              select: { internalId: true },
            });

          const mappedPoIds = new Set(
            existingPoMappings.map((m) => m.internalId),
          );

          const posToPush = await this.prisma.purchaseOrder.findMany({
            where: {
              tenantId: connection.tenantId,
              deletedAt: null,
              id: { notIn: Array.from(mappedPoIds) },
            },
            take: batchSize,
            orderBy: { createdAt: "desc" },
          });

          for (const po of posToPush) {
            try {
              const externalId = await adapter.pushPurchaseOrder(po);
              await this.prisma.erpEntityMapping.create({
                data: {
                  tenantId: connection.tenantId,
                  erpConnectionId: connection.id,
                  entityType: "purchase_order",
                  internalId: po.id,
                  externalId,
                  externalRef: po.poNumber,
                  lastSyncedAt: new Date(),
                },
              });
              totalSyncedItems++;
            } catch (poErr) {
              totalErrorCount++;
              const msg =
                poErr instanceof Error ? poErr.message : "PO push failed";
              syncErrors.push(`PurchaseOrder ${po.id}: ${msg}`);
            }
          }
        }

        // Pull purchase orders from ERP
        if (
          (direction === "pull" || direction === "bidirectional") &&
          typeof adapter.pullPurchaseOrders === "function"
        ) {
          const since =
            connection.lastSyncAt ||
            new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
          try {
            const pulledPOs = await adapter.pullPurchaseOrders(since);
            totalSyncedItems += pulledPOs.length;
          } catch (pullErr) {
            totalErrorCount++;
            const msg =
              pullErr instanceof Error
                ? pullErr.message
                : "Failed to pull purchase orders";
            syncErrors.push(`Pull PurchaseOrders: ${msg}`);
          }
        }
      }

      const syncStatus =
        totalErrorCount === 0
          ? "success"
          : totalSyncedItems > 0
            ? "partial"
            : "failed";

      const primaryErrorMessage =
        syncErrors.length > 0 ? syncErrors.slice(0, 5).join("; ") : null;

      await this.prisma.erpSyncLog.update({
        where: { id: syncLog.id },
        data: {
          status: syncStatus,
          errorMessage: primaryErrorMessage,
          responsePayload: {
            totalSyncedItems,
            totalErrorCount,
            errors: syncErrors,
            details: syncDetails,
          } as Prisma.InputJsonValue,
          completedAt: new Date(),
        },
      });

      await this.prisma.erpConnection.update({
        where: { id: connection.id },
        data: {
          status: "connected",
          lastSyncAt: new Date(),
          lastSyncStatus: syncStatus,
          lastSyncItemCount: totalSyncedItems,
          lastSyncErrorCount: totalErrorCount,
        },
      });

      const durationMs = Date.now() - startTime;
      logger.info(
        {
          connectionId: connection.id,
          syncStatus,
          totalSyncedItems,
          totalErrorCount,
          durationMs,
        },
        "[ErpSyncEngine] ERP sync completed",
      );

      return {
        success: syncStatus === "success" || syncStatus === "partial",
        itemCount: totalSyncedItems,
        errorCount: totalErrorCount,
        errors: syncErrors,
        durationMs,
      };
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : "Unknown error during ERP sync";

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
          lastSyncErrorCount: (connection.lastSyncErrorCount ?? 0) + 1,
        },
      });

      logger.error(
        { err, connectionId: connection.id },
        "[ErpSyncEngine] ERP sync failed critically",
      );

      throw err;
    }
  }
}
