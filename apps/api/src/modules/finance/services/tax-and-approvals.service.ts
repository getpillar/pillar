import { prisma, runInTransaction } from "@pillar/database";
import {
  sumMoney,
  type ApprovalEntityType,
  type CreateApprovalMatrixPayload,
  type CreateTaxProfilePayload,
  type TaxCalculationPreviewPayload,
  type TaxEntityType,
  type UpdateApprovalMatrixPayload,
  type UpdateTaxProfilePayload,
} from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";
import {
  computeTaxSummary,
  resolveTenantTaxProfile,
  type TaxDbClient,
} from "@/modules/finance/domain/tax-engine.rules.js";
import {
  closePendingApprovalRequest,
  hasRequiredApprovalRole,
  type ApprovalMatrixDbClient,
} from "@/common/services/approval-matrix.service.js";
import * as ExpenseService from "@/modules/budget/services/expense.service.js";
import * as ChangeOrderService from "@/modules/change-orders/services/change-order.service.js";
import * as CheckRunService from "@/modules/finance/services/check-run.service.js";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service.js";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";

function deriveIndirectTaxRate(
  indirectTaxRate: number | undefined,
  components: Array<{ ratePercent: number }> | undefined,
): number {
  if (
    components &&
    components.length > 0 &&
    (!indirectTaxRate || indirectTaxRate === 0)
  ) {
    return sumMoney(
      components.map((c) => c.ratePercent),
      4,
    ).toNumber(4);
  }
  return indirectTaxRate ?? 0;
}

export const listTaxProfiles = async (
  tenantId: string,
  includeInactive = false,
) => {
  const profiles = await prisma.taxProfile.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(includeInactive ? {} : { isActive: true }),
    },
    orderBy: [{ isDefault: "desc" }, { code: "asc" }],
  });

  return { data: profiles };
};

export const createTaxProfile = async (
  tenantId: string,
  userId: string,
  payload: CreateTaxProfilePayload,
) => {
  const duplicate = await prisma.taxProfile.findFirst({
    where: { tenantId, code: payload.code, deletedAt: null },
    select: { id: true },
  });
  if (duplicate) {
    return {
      error: "DUPLICATE_CODE" as const,
      message: `Tax profile code "${payload.code}" already exists.`,
    };
  }

  const indirectTaxRate = deriveIndirectTaxRate(
    payload.indirectTaxRate,
    payload.components,
  );

  const created = await runInTransaction(async (tx) => {
    if (payload.isDefault) {
      await tx.taxProfile.updateMany({
        where: { tenantId, isDefault: true, deletedAt: null },
        data: { isDefault: false },
      });
    }

    return tx.taxProfile.create({
      data: {
        tenantId,
        name: payload.name,
        code: payload.code,
        regime: payload.regime,
        countryCode: payload.countryCode,
        regionCode: payload.regionCode ?? null,
        indirectTaxRate,
        components: payload.components,
        withholdingRate: payload.withholdingRate,
        withholdingCode: payload.withholdingCode ?? null,
        withholdingBase: payload.withholdingBase,
        retainageTaxRule: payload.retainageTaxRule,
        isRecoverableInputCredit: payload.isRecoverableInputCredit,
        isDefault: payload.isDefault,
      },
    });
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "created",
      entityType: "tax_profile",
      entityId: created.id,
      entityName: `${created.code} — ${created.name}`,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*finance*");
  return { data: created };
};

export const updateTaxProfile = async (
  id: string,
  tenantId: string,
  userId: string,
  payload: UpdateTaxProfilePayload,
) => {
  const existing = await prisma.taxProfile.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (payload.code && payload.code !== existing.code) {
    const dup = await prisma.taxProfile.findFirst({
      where: {
        tenantId,
        code: payload.code,
        deletedAt: null,
        id: { not: id },
      },
      select: { id: true },
    });
    if (dup) {
      return {
        error: "DUPLICATE_CODE" as const,
        message: `Tax profile code "${payload.code}" already exists.`,
      };
    }
  }

  const effectiveRate =
    payload.components !== undefined && payload.indirectTaxRate === undefined
      ? deriveIndirectTaxRate(0, payload.components)
      : payload.indirectTaxRate;

  const updated = await runInTransaction(async (tx) => {
    if (payload.isDefault) {
      await tx.taxProfile.updateMany({
        where: { tenantId, isDefault: true, deletedAt: null, id: { not: id } },
        data: { isDefault: false },
      });
    }

    return tx.taxProfile.update({
      where: { id },
      data: {
        ...(payload.name !== undefined && { name: payload.name }),
        ...(payload.code !== undefined && { code: payload.code }),
        ...(payload.regime !== undefined && { regime: payload.regime }),
        ...(payload.countryCode !== undefined && {
          countryCode: payload.countryCode,
        }),
        ...(payload.regionCode !== undefined && {
          regionCode: payload.regionCode,
        }),
        ...(effectiveRate !== undefined && { indirectTaxRate: effectiveRate }),
        ...(payload.components !== undefined && {
          components: payload.components,
        }),
        ...(payload.withholdingRate !== undefined && {
          withholdingRate: payload.withholdingRate,
        }),
        ...(payload.withholdingCode !== undefined && {
          withholdingCode: payload.withholdingCode,
        }),
        ...(payload.withholdingBase !== undefined && {
          withholdingBase: payload.withholdingBase,
        }),
        ...(payload.retainageTaxRule !== undefined && {
          retainageTaxRule: payload.retainageTaxRule,
        }),
        ...(payload.isRecoverableInputCredit !== undefined && {
          isRecoverableInputCredit: payload.isRecoverableInputCredit,
        }),
        ...(payload.isDefault !== undefined && {
          isDefault: payload.isDefault,
        }),
        ...(payload.isActive !== undefined && { isActive: payload.isActive }),
      },
    });
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "updated",
      entityType: "tax_profile",
      entityId: updated.id,
      entityName: `${updated.code} — ${updated.name}`,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*finance*");
  return { data: updated };
};

export const deleteTaxProfile = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const existing = await prisma.taxProfile.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.taxProfile.update({
    where: { id },
    data: { deletedAt: new Date(), isActive: false, isDefault: false },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "deleted",
      entityType: "tax_profile",
      entityId: id,
      entityName: `${existing.code} — ${existing.name}`,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*finance*");
  return { data: true };
};

export const previewTaxCalculation = async (
  tenantId: string,
  payload: TaxCalculationPreviewPayload,
) => {
  const profileResult = await resolveTenantTaxProfile(
    prisma as unknown as TaxDbClient,
    tenantId,
    payload.taxProfileId,
  );
  if (!profileResult.found) {
    return {
      error: "TAX_PROFILE_NOT_FOUND" as const,
      message: profileResult.message,
    };
  }

  const summary = computeTaxSummary({
    entityType: payload.entityType,
    subtotal: payload.subtotal,
    retainageAmount: payload.retainageAmount,
    shippingCost: payload.shippingCost,
    profile: profileResult.profile,
    overrideIndirectTaxRate: payload.overrideIndirectTaxRate,
    overrideWithholdingRate: payload.overrideWithholdingRate,
  });

  return { data: summary };
};

export const listEntityTaxLines = async (
  tenantId: string,
  entityType: TaxEntityType,
  entityId: string,
) => {
  const lines = await prisma.taxLine.findMany({
    where: { tenantId, entityType, entityId },
    orderBy: [{ isWithholding: "asc" }, { createdAt: "asc" }],
  });
  return { data: lines };
};

export const listApprovalMatrices = async (
  tenantId: string,
  entityType?: ApprovalEntityType,
) => {
  const matrices = await prisma.approvalMatrix.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(entityType ? { entityType } : {}),
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
    },
    orderBy: [
      { entityType: "asc" },
      { priority: "desc" },
      { minAmount: "asc" },
    ],
  });

  return { data: matrices };
};

export const createApprovalMatrix = async (
  tenantId: string,
  userId: string,
  payload: CreateApprovalMatrixPayload,
) => {
  if (payload.legalEntityId) {
    const entity = await prisma.legalEntity.findFirst({
      where: { id: payload.legalEntityId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!entity) {
      return {
        error: "LEGAL_ENTITY_NOT_FOUND" as const,
        message: "Legal entity not found in this tenant.",
      };
    }
  }

  const orderedSteps = [...payload.steps].sort(
    (a, b) => a.stepOrder - b.stepOrder,
  );

  const created = await prisma.approvalMatrix.create({
    data: {
      tenantId,
      legalEntityId: payload.legalEntityId ?? null,
      name: payload.name,
      entityType: payload.entityType,
      minAmount: payload.minAmount,
      maxAmount: payload.maxAmount ?? null,
      priority: payload.priority,
      isActive: payload.isActive,
      steps: {
        create: orderedSteps.map((step, index) => ({
          tenantId,
          stepOrder: index + 1,
          requiredRole: step.requiredRole,
          stepLabel: step.stepLabel,
        })),
      },
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "created",
      entityType: "approval_matrix",
      entityId: created.id,
      entityName: `${created.entityType}: ${created.name}`,
    },
  });

  return { data: created };
};

export const updateApprovalMatrix = async (
  id: string,
  tenantId: string,
  userId: string,
  payload: UpdateApprovalMatrixPayload,
) => {
  const existing = await prisma.approvalMatrix.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });
  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  const nextMin =
    payload.minAmount !== undefined
      ? payload.minAmount
      : Number(existing.minAmount);
  const nextMax =
    payload.maxAmount !== undefined
      ? payload.maxAmount
      : existing.maxAmount !== null
        ? Number(existing.maxAmount)
        : null;

  if (nextMax !== null && nextMax <= nextMin) {
    return {
      error: "INVALID_RANGE" as const,
      message: "maxAmount must be greater than minAmount",
    };
  }

  const updated = await runInTransaction(async (tx) => {
    if (payload.steps && payload.steps.length > 0) {
      await tx.approvalMatrixStep.deleteMany({
        where: { approvalMatrixId: id, tenantId },
      });
      const sorted = [...payload.steps].sort(
        (a, b) => a.stepOrder - b.stepOrder,
      );
      await tx.approvalMatrixStep.createMany({
        data: sorted.map((step, index) => ({
          tenantId,
          approvalMatrixId: id,
          stepOrder: index + 1,
          requiredRole: step.requiredRole,
          stepLabel: step.stepLabel,
        })),
      });
    }

    return tx.approvalMatrix.update({
      where: { id },
      data: {
        ...(payload.legalEntityId !== undefined && {
          legalEntityId: payload.legalEntityId,
        }),
        ...(payload.name !== undefined && { name: payload.name }),
        ...(payload.entityType !== undefined && {
          entityType: payload.entityType,
        }),
        ...(payload.minAmount !== undefined && {
          minAmount: payload.minAmount,
        }),
        ...(payload.maxAmount !== undefined && {
          maxAmount: payload.maxAmount,
        }),
        ...(payload.priority !== undefined && { priority: payload.priority }),
        ...(payload.isActive !== undefined && { isActive: payload.isActive }),
      },
      include: {
        steps: { orderBy: { stepOrder: "asc" } },
      },
    });
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "updated",
      entityType: "approval_matrix",
      entityId: updated.id,
      entityName: `${updated.entityType}: ${updated.name}`,
    },
  });

  return { data: updated };
};

export const deleteApprovalMatrix = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const existing = await prisma.approvalMatrix.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.approvalMatrix.update({
    where: { id },
    data: { deletedAt: new Date(), isActive: false },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "deleted",
      entityType: "approval_matrix",
      entityId: id,
      entityName: `${existing.entityType}: ${existing.name}`,
    },
  });

  return { data: true };
};

export const listApprovalRequests = async (
  tenantId: string,
  query?: {
    status?: string;
    entityType?: ApprovalEntityType;
    entityId?: string;
  },
) => {
  const requests = await prisma.approvalRequest.findMany({
    where: {
      tenantId,
      ...(query?.status ? { status: query.status } : {}),
      ...(query?.entityType ? { entityType: query.entityType } : {}),
      ...(query?.entityId ? { entityId: query.entityId } : {}),
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 100,
  });

  return { data: requests };
};

export const approveApprovalRequest = async (
  requestId: string,
  tenantId: string,
  userId: string,
  userRole: string | undefined,
  comments?: string | null,
) => {
  const approvalReq = await prisma.approvalRequest.findFirst({
    where: { id: requestId, tenantId },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });
  if (!approvalReq) {
    return { error: "NOT_FOUND" as const };
  }
  if (approvalReq.status !== "PENDING") {
    return {
      error: "INVALID_STATE" as const,
      message: `Approval request is already ${approvalReq.status}.`,
    };
  }

  switch (approvalReq.entityType as ApprovalEntityType) {
    case "PURCHASE_ORDER":
      return PurchaseOrderService.changePurchaseOrderStatus(
        approvalReq.entityId,
        tenantId,
        userId,
        { status: "approved", notes: comments ?? undefined },
        userRole,
      );
    case "CHANGE_ORDER":
      return ChangeOrderService.approveChangeOrder(
        approvalReq.entityId,
        tenantId,
        userId,
        {},
        userRole,
      );
    case "EXPENSE":
      return ExpenseService.approveExpense(
        approvalReq.entityId,
        tenantId,
        userId,
        userRole,
      );
    case "CHECK_RUN":
      return CheckRunService.approveCheckRun(
        approvalReq.entityId,
        tenantId,
        userId,
        userRole,
      );
    case "PAYMENT_APPLICATION":
      return PaymentApplicationService.updatePaymentApplicationStatus(
        approvalReq.entityId,
        tenantId,
        "approved",
        userId,
        { notes: comments ?? undefined },
        userRole,
      );
    default:
      return {
        error: "BAD_REQUEST" as const,
        message: `Unsupported approval entity type "${approvalReq.entityType}".`,
      };
  }
};

export const rejectApprovalRequest = async (
  requestId: string,
  tenantId: string,
  userId: string,
  userRole: string | undefined,
  comments?: string | null,
) => {
  const approvalReq = await prisma.approvalRequest.findFirst({
    where: { id: requestId, tenantId },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });
  if (!approvalReq) {
    return { error: "NOT_FOUND" as const };
  }
  if (approvalReq.status !== "PENDING") {
    return {
      error: "INVALID_STATE" as const,
      message: `Approval request is already ${approvalReq.status}.`,
    };
  }

  const activeStep = approvalReq.steps.find(
    (s) => s.stepOrder === approvalReq.currentStep && s.status === "PENDING",
  );
  if (
    activeStep &&
    userRole &&
    !hasRequiredApprovalRole(userRole, activeStep.requiredRole)
  ) {
    return {
      error: "APPROVAL_ROLE_REQUIRED" as const,
      message: `Rejecting step ${activeStep.stepOrder} ("${activeStep.stepLabel}") requires role "${activeStep.requiredRole}".`,
    };
  }

  const reason = comments?.trim() || "Rejected via approval matrix workflow";

  switch (approvalReq.entityType as ApprovalEntityType) {
    case "PURCHASE_ORDER":
      return PurchaseOrderService.changePurchaseOrderStatus(
        approvalReq.entityId,
        tenantId,
        userId,
        { status: "rejected", notes: reason },
        userRole,
      );
    case "CHANGE_ORDER":
      return ChangeOrderService.rejectChangeOrder(
        approvalReq.entityId,
        tenantId,
        userId,
        { reason },
      );
    case "EXPENSE":
      return ExpenseService.rejectExpense(
        approvalReq.entityId,
        tenantId,
        userId,
      );
    case "PAYMENT_APPLICATION":
      return PaymentApplicationService.updatePaymentApplicationStatus(
        approvalReq.entityId,
        tenantId,
        "rejected",
        userId,
        { notes: reason },
        userRole,
      );
    case "CHECK_RUN":
      await closePendingApprovalRequest(
        prisma as unknown as ApprovalMatrixDbClient,
        {
          tenantId,
          entityType: "CHECK_RUN",
          entityId: approvalReq.entityId,
          outcome: "REJECTED",
          actorId: userId,
          comments: reason,
        },
      );
      return { data: { id: approvalReq.id, status: "REJECTED" } };
    default:
      return {
        error: "BAD_REQUEST" as const,
        message: `Unsupported approval entity type "${approvalReq.entityType}".`,
      };
  }
};
