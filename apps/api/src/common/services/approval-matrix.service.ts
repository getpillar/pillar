import {
  MoneyDecimal,
  type ApprovalEntityType,
  type ApprovalRole,
  type DecimalInput,
} from "@pillar/shared";

const APPROVAL_ROLE_RANK: Record<string, number> = {
  manager: 1,
  admin: 2,
  owner: 3,
};

export interface ApprovalMatrixStepRecord {
  id: string;
  approvalMatrixId: string;
  stepOrder: number;
  requiredRole: string;
  stepLabel: string;
}

export interface ApprovalMatrixRecord {
  id: string;
  tenantId: string;
  legalEntityId?: string | null;
  name: string;
  entityType: string;
  minAmount: DecimalInput;
  maxAmount?: DecimalInput | null;
  priority: number;
  isActive: boolean;
  steps: ApprovalMatrixStepRecord[];
}

export interface ApprovalRequestStepRecord {
  id: string;
  tenantId: string;
  approvalRequestId: string;
  stepOrder: number;
  requiredRole: string;
  stepLabel: string;
  status: string;
  actedBy?: string | null;
  actedAt?: Date | null;
  comments?: string | null;
}

export interface ApprovalRequestRecord {
  id: string;
  tenantId: string;
  approvalMatrixId?: string | null;
  entityType: string;
  entityId: string;
  projectId?: string | null;
  amount: DecimalInput;
  currency: string;
  currentStep: number;
  totalSteps: number;
  status: string;
  requestedBy?: string | null;
  completedAt?: Date | null;
  steps: ApprovalRequestStepRecord[];
}

export interface ApprovalMatrixDbClient {
  approvalMatrix?: {
    findMany?: (args: {
      where: Record<string, unknown>;
      include?: Record<string, unknown>;
      orderBy?: Array<Record<string, unknown>>;
    }) => Promise<ApprovalMatrixRecord[]>;
  };
  approvalRequest?: {
    findFirst?: (args: {
      where: Record<string, unknown>;
      include?: Record<string, unknown>;
      orderBy?: Record<string, unknown>;
    }) => Promise<ApprovalRequestRecord | null>;
    create?: (args: {
      data: Record<string, unknown>;
      include?: Record<string, unknown>;
    }) => Promise<ApprovalRequestRecord>;
    update?: (args: {
      where: { id: string };
      data: Record<string, unknown>;
      include?: Record<string, unknown>;
    }) => Promise<ApprovalRequestRecord>;
    updateMany?: (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => Promise<{ count: number }>;
  };
  approvalRequestStep?: {
    update?: (args: {
      where: { id: string };
      data: Record<string, unknown>;
    }) => Promise<unknown>;
    updateMany?: (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => Promise<{ count: number }>;
  };
  tenantMembership?: {
    findFirst?: (args: {
      where: Record<string, unknown>;
      select?: Record<string, boolean>;
    }) => Promise<{ role?: string | null } | null>;
  };
}

export function getApprovalRoleRank(role?: string | null): number {
  if (!role) return 0;
  return APPROVAL_ROLE_RANK[role.toLowerCase()] ?? 0;
}

export function hasRequiredApprovalRole(
  userRole?: string | null,
  requiredRole?: ApprovalRole | string | null,
): boolean {
  if (!requiredRole) return true;
  return getApprovalRoleRank(userRole) >= getApprovalRoleRank(requiredRole);
}

async function resolveApproverRole(
  db: ApprovalMatrixDbClient | null | undefined,
  tenantId: string,
  userId: string,
  explicitRole?: string | null,
): Promise<string | null> {
  if (explicitRole) {
    return explicitRole.toLowerCase();
  }
  if (typeof db?.tenantMembership?.findFirst === "function") {
    const membership = await db.tenantMembership.findFirst({
      where: { tenantId, userId },
      select: { role: true },
    });
    return membership?.role?.toLowerCase() ?? null;
  }
  return null;
}

/**
 * Selects the highest-priority active ApprovalMatrix matching `(tenantId, entityType, amount)`
 * using half-open `[minAmount, maxAmount)` bounds and preferring entity-specific rules over
 * tenant-wide defaults.
 */
export async function findMatchingApprovalMatrix(
  db: ApprovalMatrixDbClient | null | undefined,
  params: {
    tenantId: string;
    entityType: ApprovalEntityType;
    amount: DecimalInput;
    legalEntityId?: string | null;
  },
): Promise<ApprovalMatrixRecord | null> {
  if (typeof db?.approvalMatrix?.findMany !== "function") {
    return null;
  }

  const candidates = await db.approvalMatrix.findMany({
    where: {
      tenantId: params.tenantId,
      entityType: params.entityType,
      isActive: true,
      deletedAt: null,
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
    },
    orderBy: [
      { priority: "desc" },
      { minAmount: "desc" },
      { createdAt: "asc" },
    ],
  });

  if (!Array.isArray(candidates) || candidates.length === 0) {
    return null;
  }

  const amountDec = MoneyDecimal.from(params.amount).round(2);
  const matching = candidates.filter((rule) => {
    if (!rule.steps || rule.steps.length === 0) return false;
    if (
      rule.legalEntityId &&
      params.legalEntityId &&
      rule.legalEntityId !== params.legalEntityId
    ) {
      return false;
    }
    if (rule.legalEntityId && !params.legalEntityId) {
      return false;
    }
    const minDec = MoneyDecimal.from(rule.minAmount).round(2);
    if (amountDec.lt(minDec)) {
      return false;
    }
    if (rule.maxAmount !== null && rule.maxAmount !== undefined) {
      const maxDec = MoneyDecimal.from(rule.maxAmount).round(2);
      if (amountDec.gte(maxDec)) {
        return false;
      }
    }
    return true;
  });

  if (matching.length === 0) {
    return null;
  }

  // Prefer legalEntityId-specific rules before tenant-wide defaults, then priority desc, minAmount desc
  matching.sort((a, b) => {
    const aEntitySpecific = a.legalEntityId ? 1 : 0;
    const bEntitySpecific = b.legalEntityId ? 1 : 0;
    if (bEntitySpecific !== aEntitySpecific) {
      return bEntitySpecific - aEntitySpecific;
    }
    if (b.priority !== a.priority) {
      return b.priority - a.priority;
    }
    return MoneyDecimal.from(b.minAmount).cmp(MoneyDecimal.from(a.minAmount));
  });

  return matching[0] ?? null;
}

/**
 * Ensures a multi-step `ApprovalRequest` exists if an `ApprovalMatrix` rule matches the entity.
 */
export async function ensureApprovalRequest(
  db: ApprovalMatrixDbClient | null | undefined,
  params: {
    tenantId: string;
    entityType: ApprovalEntityType;
    entityId: string;
    projectId?: string | null;
    legalEntityId?: string | null;
    amount: DecimalInput;
    currency?: string;
    requestedBy?: string | null;
  },
): Promise<ApprovalRequestRecord | null> {
  if (
    typeof db?.approvalRequest?.findFirst !== "function" ||
    typeof db?.approvalRequest?.create !== "function"
  ) {
    return null;
  }

  const existing = await db.approvalRequest.findFirst({
    where: {
      tenantId: params.tenantId,
      entityType: params.entityType,
      entityId: params.entityId,
      status: "PENDING",
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
    },
  });

  if (existing) {
    return existing;
  }

  const matrix = await findMatchingApprovalMatrix(db, {
    tenantId: params.tenantId,
    entityType: params.entityType,
    amount: params.amount,
    legalEntityId: params.legalEntityId,
  });

  if (!matrix || matrix.steps.length === 0) {
    return null;
  }

  const orderedSteps = [...matrix.steps].sort(
    (a, b) => a.stepOrder - b.stepOrder,
  );
  const amountNum = MoneyDecimal.from(params.amount).toNumber(2);

  return db.approvalRequest.create({
    data: {
      tenantId: params.tenantId,
      approvalMatrixId: matrix.id,
      entityType: params.entityType,
      entityId: params.entityId,
      projectId: params.projectId ?? null,
      amount: amountNum,
      currency: (params.currency || "USD").trim().toUpperCase(),
      currentStep: 1,
      totalSteps: orderedSteps.length,
      status: "PENDING",
      requestedBy: params.requestedBy ?? null,
      steps: {
        create: orderedSteps.map((step, index) => ({
          tenantId: params.tenantId,
          stepOrder: index + 1,
          requiredRole: step.requiredRole,
          stepLabel: step.stepLabel,
          status: "PENDING",
        })),
      },
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
    },
  });
}

export type ApprovalMatrixEvaluationResult =
  | { status: "NO_MATRIX" }
  | {
      status: "PENDING_NEXT_STEP";
      approvalRequest: ApprovalRequestRecord;
      message: string;
    }
  | {
      status: "APPROVED";
      approvalRequest: ApprovalRequestRecord;
    }
  | {
      status: "ROLE_REQUIRED";
      requiredRole: string;
      currentStep: number;
      totalSteps: number;
      message: string;
    }
  | {
      status: "SOD_VIOLATION";
      message: string;
    };

/**
 * Evaluates and advances a multi-step sequential approval workflow inside an active transaction.
 * Returns `NO_MATRIX` if the tenant has no matching approval matrix rule for this entity & amount,
 * allowing single-step approval behavior to remain backward-compatible.
 */
export async function evaluateOrAdvanceApprovalMatrix(
  db: ApprovalMatrixDbClient | null | undefined,
  params: {
    tenantId: string;
    entityType: ApprovalEntityType;
    entityId: string;
    projectId?: string | null;
    legalEntityId?: string | null;
    amount: DecimalInput;
    currency?: string;
    requestedBy?: string | null;
    approverId: string;
    approverRole?: string | null;
    comments?: string | null;
  },
): Promise<ApprovalMatrixEvaluationResult> {
  if (
    typeof db?.approvalRequest?.findFirst !== "function" ||
    typeof db?.approvalRequest?.update !== "function"
  ) {
    return { status: "NO_MATRIX" };
  }

  const request = await ensureApprovalRequest(db, {
    tenantId: params.tenantId,
    entityType: params.entityType,
    entityId: params.entityId,
    projectId: params.projectId,
    legalEntityId: params.legalEntityId,
    amount: params.amount,
    currency: params.currency,
    requestedBy: params.requestedBy,
  });

  if (!request) {
    return { status: "NO_MATRIX" };
  }

  const activeStep = request.steps.find(
    (s) => s.stepOrder === request.currentStep && s.status === "PENDING",
  );

  if (!activeStep) {
    return { status: "APPROVED", approvalRequest: request };
  }

  // Multi-step Segregation of Duties: the same user cannot sign two different tiers of one workflow.
  const alreadySignedEarlierStep = request.steps.some(
    (s) => s.status === "APPROVED" && s.actedBy === params.approverId,
  );
  if (alreadySignedEarlierStep) {
    return {
      status: "SOD_VIOLATION",
      message: `Multi-step approval segregation of duties violation: you already signed an earlier tier on this approval chain. Step ${activeStep.stepOrder} (${activeStep.stepLabel}) requires a different "${activeStep.requiredRole}" approver.`,
    };
  }

  const effectiveRole = await resolveApproverRole(
    db,
    params.tenantId,
    params.approverId,
    params.approverRole,
  );

  if (
    effectiveRole !== null &&
    !hasRequiredApprovalRole(effectiveRole, activeStep.requiredRole)
  ) {
    return {
      status: "ROLE_REQUIRED",
      requiredRole: activeStep.requiredRole,
      currentStep: activeStep.stepOrder,
      totalSteps: request.totalSteps,
      message: `Approval step ${activeStep.stepOrder} of ${request.totalSteps} ("${activeStep.stepLabel}") requires role "${activeStep.requiredRole}".`,
    };
  }

  const now = new Date();
  if (typeof db.approvalRequestStep?.update === "function") {
    await db.approvalRequestStep.update({
      where: { id: activeStep.id },
      data: {
        status: "APPROVED",
        actedBy: params.approverId,
        actedAt: now,
        comments: params.comments ?? null,
      },
    });
  } else if (typeof db.approvalRequestStep?.updateMany === "function") {
    await db.approvalRequestStep.updateMany({
      where: { id: activeStep.id, tenantId: params.tenantId },
      data: {
        status: "APPROVED",
        actedBy: params.approverId,
        actedAt: now,
        comments: params.comments ?? null,
      },
    });
  }

  const isFinalStep = request.currentStep >= request.totalSteps;

  if (!isFinalStep) {
    const nextStepOrder = request.currentStep + 1;
    const updatedRequest = await db.approvalRequest.update({
      where: { id: request.id },
      data: {
        currentStep: nextStepOrder,
      },
      include: {
        steps: { orderBy: { stepOrder: "asc" } },
      },
    });

    const nextStep = updatedRequest.steps.find(
      (s) => s.stepOrder === nextStepOrder,
    );

    return {
      status: "PENDING_NEXT_STEP",
      approvalRequest: updatedRequest,
      message: nextStep
        ? `Step ${activeStep.stepOrder} ("${activeStep.stepLabel}") approved. Awaiting step ${nextStep.stepOrder} of ${updatedRequest.totalSteps}: "${nextStep.stepLabel}" (${nextStep.requiredRole}).`
        : `Step ${activeStep.stepOrder} approved. Awaiting remaining approval steps.`,
    };
  }

  const completedRequest = await db.approvalRequest.update({
    where: { id: request.id },
    data: {
      status: "APPROVED",
      completedAt: now,
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
    },
  });

  return {
    status: "APPROVED",
    approvalRequest: completedRequest,
  };
}

/**
 * Marks any active `PENDING` approval request for an entity as `REJECTED` or `CANCELLED`.
 */
export async function closePendingApprovalRequest(
  db: ApprovalMatrixDbClient | null | undefined,
  params: {
    tenantId: string;
    entityType: ApprovalEntityType;
    entityId: string;
    outcome: "REJECTED" | "CANCELLED";
    actorId?: string | null;
    comments?: string | null;
  },
): Promise<void> {
  if (typeof db?.approvalRequest?.findFirst !== "function") {
    return;
  }

  const pending = await db.approvalRequest.findFirst({
    where: {
      tenantId: params.tenantId,
      entityType: params.entityType,
      entityId: params.entityId,
      status: "PENDING",
    },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });

  if (!pending) return;

  const now = new Date();
  if (
    params.outcome === "REJECTED" &&
    typeof db.approvalRequestStep?.update === "function"
  ) {
    const activeStep = pending.steps.find(
      (s) => s.stepOrder === pending.currentStep && s.status === "PENDING",
    );
    if (activeStep) {
      await db.approvalRequestStep.update({
        where: { id: activeStep.id },
        data: {
          status: "REJECTED",
          actedBy: params.actorId ?? null,
          actedAt: now,
          comments: params.comments ?? null,
        },
      });
    }
  }

  if (typeof db.approvalRequest.update === "function") {
    await db.approvalRequest.update({
      where: { id: pending.id },
      data: {
        status: params.outcome,
        completedAt: now,
      },
    });
  }
}
