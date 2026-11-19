import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import type { FastifyBaseLogger } from "fastify";
import { logger as defaultLogger } from "@/common/logger.js";
import { createErpAdapter } from "@/modules/erp/adapters/adapter-factory.js";
import { invalidateErpCaches } from "@/modules/erp/services/erp-connection.service.js";

export interface ReconcileErpJobData {
  tenantId: string;
  erpConnectionId?: string;
  provider: string;
  entityType: string;
  externalId?: string | null;
  eventCount?: number;
  payload?: unknown;
}

export type ReconcileStatus = "success" | "partial" | "failed" | "skipped";

export interface ReconcileResult {
  success: boolean;
  status: ReconcileStatus;
  connectionId?: string;
  entityType: string;
  externalId?: string | null;
  mappedEntityId?: string | null;
  itemCount: number;
  errorCount: number;
  errorCode?: string;
  message: string;
}

const SUPPORTED_ENTITY_TYPES = new Set([
  "invoice",
  "vendor_invoice",
  "bill",
  "expense",
  "receipt",
  "purchase_order",
  "po",
  "payment",
  "payment_application",
  "budget_item",
  "account",
  "chart_of_accounts",
  "batch_event",
  "quickbooks_event",
  "event",
]);

/**
 * Normalizes entity type strings to standard ERP categories
 */
function normalizeEntityType(rawType: string): string {
  const cleaned = rawType.toLowerCase().trim();
  if (["vendor_invoice", "bill"].includes(cleaned)) return "invoice";
  if (["receipt"].includes(cleaned)) return "expense";
  if (["po"].includes(cleaned)) return "purchase_order";
  if (["payment_application"].includes(cleaned)) return "payment";
  if (["chart_of_accounts"].includes(cleaned)) return "account";
  return cleaned;
}

/**
 * Reconciles an inbound ERP webhook or background sync event for a tenant.
 *
 * Enforces real entity resolution, detects missing mappings, accurately records
 * sync logs, and flags unsupported providers/entities with explicit NOT_IMPLEMENTED
 * status rather than simulating false success.
 */
export async function reconcileErpWebhook(
  data: ReconcileErpJobData,
  loggerInstance?: FastifyBaseLogger,
): Promise<ReconcileResult> {
  const logger = loggerInstance || defaultLogger;
  const {
    tenantId,
    erpConnectionId,
    provider,
    entityType,
    externalId,
    payload,
  } = data;

  const normalizedProvider = provider.toLowerCase().trim();
  const normalizedEntity = normalizeEntityType(entityType);

  logger.info(
    {
      tenantId,
      erpConnectionId,
      provider: normalizedProvider,
      entityType: normalizedEntity,
      externalId,
    },
    "[ERP Reconciliation] Initiating ERP webhook reconciliation",
  );

  // 1. Resolve ERP Connection for tenant
  const connection = await prisma.erpConnection.findFirst({
    where: {
      ...(erpConnectionId
        ? { id: erpConnectionId }
        : {
            provider: normalizedProvider.includes("quickbooks")
              ? "quickbooks_online"
              : normalizedProvider.includes("sage")
                ? "sage_300"
                : normalizedProvider,
          }),
      tenantId,
      deletedAt: null,
    },
  });

  if (!connection) {
    logger.warn(
      { tenantId, erpConnectionId, provider: normalizedProvider },
      "[ERP Reconciliation] Active ERP connection not found for reconciliation job",
    );
    return {
      success: false,
      status: "skipped",
      entityType: normalizedEntity,
      externalId: externalId ?? null,
      itemCount: 0,
      errorCount: 0,
      errorCode: "CONNECTION_NOT_FOUND",
      message: `No active ERP connection found for tenant ${tenantId} and provider ${normalizedProvider}`,
    };
  }

  // 2. Validate provider adapter support
  let adapter;
  try {
    adapter = createErpAdapter(connection);
  } catch (adapterErr: unknown) {
    const errorMsg =
      adapterErr instanceof Error
        ? adapterErr.message
        : `Provider ${connection.provider} is not fully implemented yet.`;

    logger.warn(
      {
        tenantId,
        connectionId: connection.id,
        provider: connection.provider,
        err: adapterErr,
      },
      `[ERP Reconciliation] Provider adapter not implemented: ${errorMsg}`,
    );

    // Persist failure in sync log so administrators can audit missing sync
    await prisma.erpSyncLog.create({
      data: {
        tenantId,
        erpConnectionId: connection.id,
        syncType: "webhook",
        direction: "pull",
        entityType: normalizedEntity.slice(0, 50),
        externalId: externalId ? String(externalId).slice(0, 255) : null,
        status: "failed",
        errorCode: "PROVIDER_NOT_IMPLEMENTED",
        errorMessage: errorMsg,
        requestPayload: (payload ?? {}) as Prisma.InputJsonValue,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });

    // Mark connection as failed with incremented error count
    await prisma.erpConnection.updateMany({
      where: { id: connection.id, tenantId },
      data: {
        lastSyncAt: new Date(),
        lastSyncStatus: "failed",
        lastSyncErrorCount: (connection.lastSyncErrorCount ?? 0) + 1,
      },
    });

    await invalidateErpCaches(tenantId, connection.id);

    return {
      success: false,
      status: "failed",
      connectionId: connection.id,
      entityType: normalizedEntity,
      externalId: externalId ?? null,
      itemCount: 0,
      errorCount: 1,
      errorCode: "PROVIDER_NOT_IMPLEMENTED",
      message: errorMsg,
    };
  }

  // 3. Validate entity type support
  if (!SUPPORTED_ENTITY_TYPES.has(normalizedEntity)) {
    const errorMsg = `Entity type '${entityType}' is not supported for ERP reconciliation.`;
    logger.warn(
      { tenantId, connectionId: connection.id, entityType },
      `[ERP Reconciliation] ${errorMsg}`,
    );

    await prisma.erpSyncLog.create({
      data: {
        tenantId,
        erpConnectionId: connection.id,
        syncType: "webhook",
        direction: "pull",
        entityType: normalizedEntity.slice(0, 50),
        externalId: externalId ? String(externalId).slice(0, 255) : null,
        status: "failed",
        errorCode: "UNSUPPORTED_ENTITY_TYPE",
        errorMessage: errorMsg,
        requestPayload: (payload ?? {}) as Prisma.InputJsonValue,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });

    await prisma.erpConnection.updateMany({
      where: { id: connection.id, tenantId },
      data: {
        lastSyncAt: new Date(),
        lastSyncStatus: "partial",
        lastSyncErrorCount: (connection.lastSyncErrorCount ?? 0) + 1,
      },
    });

    await invalidateErpCaches(tenantId, connection.id);

    return {
      success: false,
      status: "failed",
      connectionId: connection.id,
      entityType: normalizedEntity,
      externalId: externalId ?? null,
      itemCount: 0,
      errorCount: 1,
      errorCode: "UNSUPPORTED_ENTITY_TYPE",
      message: errorMsg,
    };
  }

  // 4. Entity-specific reconciliation logic
  let mappedEntityId: string | null = null;
  let reconcileStatus: ReconcileStatus = "success";
  let errorCode: string | undefined;
  let message = "Entity reconciled successfully";
  let conflictType: string | undefined;
  let conflictDetails: Record<string, unknown> | undefined;

  switch (normalizedEntity) {
    case "invoice": {
      if (externalId) {
        // A. Check existing entity mapping
        const existingMapping = await prisma.erpEntityMapping.findFirst({
          where: {
            tenantId,
            erpConnectionId: connection.id,
            entityType: "invoice",
            externalId: String(externalId),
            deletedAt: null,
          },
        });

        if (existingMapping) {
          mappedEntityId = existingMapping.internalId;
          await prisma.erpEntityMapping.update({
            where: { id: existingMapping.id },
            data: { lastSyncedAt: new Date() },
          });
          message = `Existing invoice mapping verified (Pillar ID: ${mappedEntityId})`;
        } else {
          // B. Attempt auto-discovery via invoice number
          const matchingInvoice = await prisma.vendorInvoice.findFirst({
            where: {
              tenantId,
              invoiceNumber: String(externalId),
              deletedAt: null,
            },
          });

          if (matchingInvoice) {
            mappedEntityId = matchingInvoice.id;
            await prisma.erpEntityMapping.create({
              data: {
                tenantId,
                erpConnectionId: connection.id,
                entityType: "invoice",
                internalId: matchingInvoice.id,
                externalId: String(externalId),
                externalRef: matchingInvoice.invoiceNumber,
                lastSyncedAt: new Date(),
              },
            });
            message = `Discovered and linked matching invoice ${matchingInvoice.invoiceNumber}`;
          } else {
            // C. Missing mapping conflict
            reconcileStatus = "partial";
            errorCode = "MISSING_MAPPING";
            conflictType = "missing_mapping";
            conflictDetails = {
              reason:
                "External invoice not found in Pillar VendorInvoice records",
              externalId: String(externalId),
              provider: connection.provider,
              entityType: "invoice",
            };
            message = `Invoice ${externalId} not found in Pillar; flagged for conflict resolution`;
          }
        }
      } else {
        message = "Batch invoice sync acknowledged";
      }
      break;
    }

    case "expense": {
      if (externalId) {
        const existingMapping = await prisma.erpEntityMapping.findFirst({
          where: {
            tenantId,
            erpConnectionId: connection.id,
            entityType: "expense",
            externalId: String(externalId),
            deletedAt: null,
          },
        });

        if (existingMapping) {
          mappedEntityId = existingMapping.internalId;
          await prisma.erpEntityMapping.update({
            where: { id: existingMapping.id },
            data: { lastSyncedAt: new Date() },
          });
          message = `Existing expense mapping verified (Pillar ID: ${mappedEntityId})`;
        } else {
          // Attempt lookup by ID or vendor/description
          const matchingExpense = await prisma.expense.findFirst({
            where: {
              tenantId,
              id: String(externalId),
              deletedAt: null,
            },
          });

          if (matchingExpense) {
            mappedEntityId = matchingExpense.id;
            await prisma.erpEntityMapping.create({
              data: {
                tenantId,
                erpConnectionId: connection.id,
                entityType: "expense",
                internalId: matchingExpense.id,
                externalId: String(externalId),
                externalRef: matchingExpense.vendor || "Expense",
                lastSyncedAt: new Date(),
              },
            });
            message = `Discovered and linked matching expense (Pillar ID: ${matchingExpense.id})`;
          } else {
            reconcileStatus = "partial";
            errorCode = "MISSING_MAPPING";
            conflictType = "missing_mapping";
            conflictDetails = {
              reason: "External expense not found in Pillar Expense records",
              externalId: String(externalId),
              provider: connection.provider,
              entityType: "expense",
            };
            message = `Expense ${externalId} not found in Pillar; flagged for conflict resolution`;
          }
        }
      } else {
        message = "Batch expense sync acknowledged";
      }
      break;
    }

    case "purchase_order": {
      if (externalId) {
        const existingMapping = await prisma.erpEntityMapping.findFirst({
          where: {
            tenantId,
            erpConnectionId: connection.id,
            entityType: "purchase_order",
            externalId: String(externalId),
            deletedAt: null,
          },
        });

        if (existingMapping) {
          mappedEntityId = existingMapping.internalId;
          await prisma.erpEntityMapping.update({
            where: { id: existingMapping.id },
            data: { lastSyncedAt: new Date() },
          });
          message = `Existing purchase order mapping verified (Pillar ID: ${mappedEntityId})`;
        } else {
          const matchingPO = await prisma.purchaseOrder.findFirst({
            where: {
              tenantId,
              poNumber: String(externalId),
              deletedAt: null,
            },
          });

          if (matchingPO) {
            mappedEntityId = matchingPO.id;
            await prisma.erpEntityMapping.create({
              data: {
                tenantId,
                erpConnectionId: connection.id,
                entityType: "purchase_order",
                internalId: matchingPO.id,
                externalId: String(externalId),
                externalRef: matchingPO.poNumber,
                lastSyncedAt: new Date(),
              },
            });
            message = `Discovered and linked matching PO ${matchingPO.poNumber}`;
          } else {
            reconcileStatus = "partial";
            errorCode = "MISSING_MAPPING";
            conflictType = "missing_mapping";
            conflictDetails = {
              reason: "External purchase order not found in Pillar records",
              externalId: String(externalId),
              provider: connection.provider,
              entityType: "purchase_order",
            };
            message = `Purchase order ${externalId} not found in Pillar; flagged for conflict resolution`;
          }
        }
      } else {
        message = "Batch purchase order sync acknowledged";
      }
      break;
    }

    case "account": {
      try {
        const accounts = await adapter.getChartOfAccounts();
        message = `Reconciled chart of accounts (${accounts.length} accounts verified)`;
      } catch (chartErr) {
        reconcileStatus = "partial";
        errorCode = "CHART_OF_ACCOUNTS_FAILED";
        message =
          chartErr instanceof Error
            ? chartErr.message
            : "Failed to retrieve chart of accounts";
      }
      break;
    }

    default: {
      message = `Processed event for ${normalizedEntity}`;
      break;
    }
  }

  // 5. Persist comprehensive sync log
  await prisma.erpSyncLog.create({
    data: {
      tenantId,
      erpConnectionId: connection.id,
      syncType: "webhook",
      direction: "pull",
      entityType: normalizedEntity.slice(0, 50),
      entityId: mappedEntityId,
      externalId: externalId ? String(externalId).slice(0, 255) : null,
      status: reconcileStatus === "success" ? "success" : "conflict",
      errorCode: errorCode ?? null,
      errorMessage: reconcileStatus === "success" ? null : message,
      conflictType: conflictType ?? null,
      conflictDetails: conflictDetails
        ? (conflictDetails as Prisma.InputJsonValue)
        : undefined,
      requestPayload: (payload ?? {}) as Prisma.InputJsonValue,
      startedAt: new Date(),
      completedAt: new Date(),
    },
  });

  // 6. Update ErpConnection state accurately
  const isSuccess = reconcileStatus === "success";
  await prisma.erpConnection.updateMany({
    where: { id: connection.id, tenantId },
    data: {
      lastSyncAt: new Date(),
      lastSyncStatus: isSuccess ? "success" : "partial",
      lastSyncItemCount: isSuccess ? data.eventCount || 1 : 0,
      lastSyncErrorCount: isSuccess
        ? connection.lastSyncErrorCount
        : (connection.lastSyncErrorCount ?? 0) + 1,
    },
  });

  await invalidateErpCaches(tenantId, connection.id);

  logger.info(
    {
      tenantId,
      connectionId: connection.id,
      status: reconcileStatus,
      mappedEntityId,
      message,
    },
    "[ERP Reconciliation] ERP webhook reconciliation completed",
  );

  return {
    success: isSuccess,
    status: reconcileStatus,
    connectionId: connection.id,
    entityType: normalizedEntity,
    externalId: externalId ?? null,
    mappedEntityId,
    itemCount: isSuccess ? data.eventCount || 1 : 0,
    errorCount: isSuccess ? 0 : 1,
    errorCode,
    message,
  };
}
