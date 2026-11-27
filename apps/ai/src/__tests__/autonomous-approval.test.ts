import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => {
  const mock: Record<string, unknown> = {
    intelligenceCard: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    task: {
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    purchaseOrder: {
      updateMany: vi.fn(),
    },
    rFI: {
      updateMany: vi.fn(),
    },
    budgetItem: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    budgetTransfer: {
      create: vi.fn(),
    },
    financialLedgerRecord: {
      create: vi.fn(),
    },
    inspection: {
      create: vi.fn(),
    },
    tenantMembership: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([{ userId: "user-pm-1" }]),
    },
    project: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ id: "proj-1", createdBy: "user-owner-1" }),
    },
    notificationPreference: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    notification: {
      create: vi.fn(),
      createMany: vi.fn(),
    },
  };
  mock.$transaction = vi.fn(async (cb: unknown) => {
    if (typeof cb === "function") {
      return (cb as (tx: typeof mock) => unknown)(mock);
    }
    return Promise.all(cb as Promise<unknown>[]);
  });
  return { mockPrisma: mock };
});

vi.mock("@pillar/database", () => {
  return {
    prisma: mockPrisma,
    Prisma: {
      Decimal: class {
        val: number;
        constructor(v: number | string) {
          this.val = Number(v);
        }
        toString() {
          return String(this.val);
        }
      },
      TransactionIsolationLevel: {
        Serializable: "Serializable",
        RepeatableRead: "RepeatableRead",
        ReadCommitted: "ReadCommitted",
      },
    },
  };
});

vi.mock("../common/redis.js", () => {
  return {
    redis: {
      publish: vi.fn().mockResolvedValue(1),
    },
    createRedisConnection: vi.fn().mockReturnValue({}),
  };
});

vi.mock("../common/queues.js", () => {
  return {
    notificationsQueue: {
      add: vi.fn().mockResolvedValue({ id: "job-1" }),
    },
  };
});

import { prisma } from "@pillar/database";
import {
  shouldRequireHumanApproval,
  evaluateAndProcessAutonomousAction,
  processHumanApproval,
  executeApprovedAction,
} from "../domain/autonomous-approval.service.js";
import { evaluateAutonomousActionTool } from "../mastra/tools/evaluate-autonomous-action.tool.js";

describe("Autonomous Agent Approval Workflows Unit Tests (Phase 1 Task 1.2)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";
  const userId = "user-pm-999";

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.intelligenceCard.updateMany).mockResolvedValue({
      count: 1,
    });
    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
      { userId: "user-pm-1" },
    ] as never);
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      name: "Commercial Tower A",
      createdBy: "user-owner-1",
    } as never);
  });

  it("should enforce safety limits on high cost/schedule impact actions", () => {
    expect(
      shouldRequireHumanApproval({
        label: "Expedite Steel Beams",
        type: "EXPEDITE_PO",
        estimatedCost: 6000, // > $5000 threshold
      }),
    ).toBe(true);

    expect(
      shouldRequireHumanApproval({
        label: "Resequence Concrete Pour",
        type: "RESEQUENCE_SCHEDULE",
        estimatedScheduleImpactDays: 4, // > 3 days threshold
      }),
    ).toBe(true);

    expect(
      shouldRequireHumanApproval({
        label: "Minor Safety Audit",
        type: "SCHEDULE_SAFETY_INSPECTION",
        estimatedCost: 100,
        estimatedScheduleImpactDays: 0,
        riskLevel: "low",
      }),
    ).toBe(false);
  });

  it("should queue high-impact actions as pending Intelligence Cards", async () => {
    vi.mocked(prisma.intelligenceCard.create).mockResolvedValue({
      id: "card-pending-101",
      tenantId,
      projectId,
      cardType: "AUTONOMOUS_ACTION_APPROVAL",
      title: "[Approval Required] Urgent RFI Escalation",
      severity: "high",
      summary: "High impact action",
      analysis: {},
      recommendedActions: [],
      sourceEventId: null,
      status: "pending_review",
      reviewedById: null,
      reviewedAt: null,
      expiresAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await evaluateAndProcessAutonomousAction({
      tenantId,
      projectId,
      action: {
        label: "Urgent RFI Escalation",
        type: "REQUEST_RFI_ESCALATION",
        riskLevel: "high",
        payload: { rfiId: "rfi-1" },
      },
    });

    expect(result.requiresApproval).toBe(true);
    expect(result.cardId).toBe("card-pending-101");
    expect(result.actionStatus).toBe("pending_review");
    expect(prisma.intelligenceCard.create).toHaveBeenCalled();
  });

  it("should execute underlying actions when human PM approves card", async () => {
    vi.mocked(prisma.intelligenceCard.findFirst).mockResolvedValue({
      id: "card-pending-101",
      tenantId,
      projectId,
      cardType: "AUTONOMOUS_ACTION_APPROVAL",
      title: "[Approval Required] Expedite PO-88",
      severity: "high",
      summary: "Needs approval",
      analysis: {},
      recommendedActions: [
        {
          label: "Expedite PO-88",
          type: "EXPEDITE_PO",
          payload: { poId: "po-88" },
        },
      ] as unknown as never,
      sourceEventId: null,
      status: "pending_review",
      reviewedById: null,
      reviewedAt: null,
      expiresAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    vi.mocked(prisma.intelligenceCard.update).mockResolvedValue({
      id: "card-pending-101",
      status: "approved",
      reviewedById: userId,
      reviewedAt: new Date(),
    } as unknown as never);

    vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({ count: 1 });

    const result = await processHumanApproval({
      tenantId,
      userId,
      cardId: "card-pending-101",
      decision: "approve",
      notes: "Approved after vendor confirmation",
    });

    expect(result.status).toBe("approved");
    expect(result.reviewedById).toBe(userId);
    expect(prisma.purchaseOrder.updateMany).toHaveBeenCalledWith({
      where: { id: "po-88", tenantId, projectId, deletedAt: null },
      data: { status: "submitted" },
    });
  });

  it("should execute REALLOCATE_BUDGET creating BudgetTransfer and Ledger entries upon PM approval", async () => {
    vi.mocked(prisma.intelligenceCard.findFirst).mockResolvedValue({
      id: "card-reallocate-55",
      tenantId,
      projectId,
      cardType: "AUTONOMOUS_ACTION_APPROVAL",
      title: "[Approval Required] Reallocate $15,000 from Contingency",
      severity: "high",
      summary: "Budget reallocation needed",
      analysis: {},
      recommendedActions: [
        {
          actionId: "act-realloc-1",
          label: "Reallocate $15,000 from Contingency",
          type: "REALLOCATE_BUDGET",
          estimatedCost: 15000,
          payload: {
            fromBudgetItemId: "item-contingency-1",
            toBudgetItemId: "item-concrete-2",
            amount: 15000,
            reason: "Concrete cost escalation",
          },
        },
      ] as unknown as never,
      sourceEventId: null,
      status: "pending_review",
      reviewedById: null,
      reviewedAt: null,
      expiresAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    vi.mocked(prisma.intelligenceCard.update).mockResolvedValue({
      id: "card-reallocate-55",
      status: "approved",
      reviewedById: userId,
      reviewedAt: new Date(),
    } as unknown as never);

    vi.mocked(prisma.budgetItem.findFirst)
      .mockResolvedValueOnce({
        id: "item-contingency-1",
        estimatedCost: 50000,
      } as unknown as never)
      .mockResolvedValueOnce({
        id: "item-concrete-2",
        estimatedCost: 80000,
      } as unknown as never);

    vi.mocked(prisma.budgetTransfer.create).mockResolvedValue({
      id: "bt-new-123",
      transferNumber: "BT-TEST-01",
    } as unknown as never);

    const result = await processHumanApproval({
      tenantId,
      userId,
      cardId: "card-reallocate-55",
      decision: "approve",
      notes: "Approved budget transfer",
    });

    expect(result.status).toBe("approved");
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.budgetItem.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "item-contingency-1" },
        data: { estimatedCost: { decrement: 15000 } },
      }),
    );
    expect(prisma.budgetItem.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "item-concrete-2" },
        data: { estimatedCost: { increment: 15000 } },
      }),
    );
    expect(prisma.budgetTransfer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId,
          projectId,
          fromBudgetItemId: "item-contingency-1",
          toBudgetItemId: "item-concrete-2",
          status: "approved",
          requestedById: userId,
          approvedById: userId,
        }),
      }),
    );
    expect(prisma.financialLedgerRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId,
          projectId,
          entryType: "DEBIT",
          sourceCategory: "AI_HITL_ACTION",
          recordedBy: userId,
        }),
      }),
    );
  });

  it("should execute SCHEDULE_SAFETY_INSPECTION creating schedule Task and Inspection record", async () => {
    vi.mocked(prisma.task.create).mockResolvedValue({
      id: "task-safety-77",
      title: "[Safety Inspection] Tower Crane Rigging Audit",
      status: "pending",
    } as unknown as never);

    vi.mocked(prisma.inspection.create).mockResolvedValue({
      id: "insp-safety-88",
      inspectionNumber: "INS-TEST-01",
      status: "scheduled",
    } as unknown as never);

    await executeApprovedAction(
      tenantId,
      projectId,
      {
        label: "Tower Crane Rigging Audit",
        type: "SCHEDULE_SAFETY_INSPECTION",
        riskLevel: "critical",
        payload: {
          title: "Tower Crane Rigging Audit",
          inspectionType: "safety",
          scheduledDate: "2026-10-15T09:00:00Z",
          location: "Sector 4 Tower Crane",
        },
      },
      userId,
    );

    expect(prisma.task.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId,
          projectId,
          title: "[Safety Inspection] Tower Crane Rigging Audit",
          status: "pending",
          priority: "urgent",
        }),
      }),
    );

    expect(prisma.inspection.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId,
          projectId,
          inspectionType: "safety",
          status: "scheduled",
          createdBy: userId,
        }),
      }),
    );
  });

  it("should evaluate autonomous action tool correctly via Mastra tool interface", async () => {
    vi.mocked(prisma.intelligenceCard.create).mockResolvedValue({
      id: "card-tool-55",
      status: "pending_review",
    } as unknown as never);

    const executeFn = evaluateAutonomousActionTool.execute!;
    const result = (await executeFn(
      {
        tenantId,
        projectId,
        actionType: "RESEQUENCE_SCHEDULE",
        label: "Resequence Steel Framing",
        estimatedScheduleImpactDays: 5,
      },
      {} as never,
    )) as { requiresApproval: boolean; cardId: string | null };

    expect(result.requiresApproval).toBe(true);
    expect(result.cardId).toBe("card-tool-55");
  });

  describe("P0-09: Atomic Human Card Approvals & Double Execution Prevention", () => {
    it("prevents double execution by rejecting concurrent approval when atomic status transition matches 0 rows", async () => {
      // Card is initially seen as pending_review
      vi.mocked(prisma.intelligenceCard.findFirst)
        .mockResolvedValueOnce({
          id: "card-pending-101",
          tenantId,
          projectId,
          status: "pending_review",
          recommendedActions: [
            {
              label: "Expedite PO-88",
              type: "EXPEDITE_PO",
              payload: { poId: "po-88" },
            },
          ] as unknown as never,
        } as unknown as never)
        // Subsequent fetch for current status when updateMany returns count: 0
        .mockResolvedValueOnce({
          status: "approved",
        } as unknown as never);

      // Concurrent race condition: another request already updated the row!
      vi.mocked(prisma.intelligenceCard.updateMany).mockResolvedValueOnce({
        count: 0,
      });

      await expect(
        processHumanApproval({
          tenantId,
          userId,
          cardId: "card-pending-101",
          decision: "approve",
        }),
      ).rejects.toThrow(
        "Card 'card-pending-101' cannot be updated because its status is already 'approved'",
      );

      // Verify NO side effect actions were executed!
      expect(prisma.purchaseOrder.updateMany).not.toHaveBeenCalled();
    });

    it("rejects approval attempt when card is already approved or rejected", async () => {
      vi.mocked(prisma.intelligenceCard.findFirst).mockResolvedValue({
        id: "card-already-done",
        tenantId,
        projectId,
        status: "approved",
      } as unknown as never);

      await expect(
        processHumanApproval({
          tenantId,
          userId,
          cardId: "card-already-done",
          decision: "approve",
        }),
      ).rejects.toThrow(
        "Card 'card-already-done' cannot be updated because its status is already 'approved'",
      );

      expect(prisma.intelligenceCard.updateMany).not.toHaveBeenCalled();
      expect(prisma.purchaseOrder.updateMany).not.toHaveBeenCalled();
    });

    it("rolls back atomic transaction when action execution fails, preventing inconsistent financial execution", async () => {
      vi.mocked(prisma.intelligenceCard.findFirst).mockResolvedValue({
        id: "card-reallocate-fail",
        tenantId,
        projectId,
        status: "pending_review",
        recommendedActions: [
          {
            label: "Reallocate $20,000",
            type: "REALLOCATE_BUDGET",
            estimatedCost: 20000,
            payload: {
              fromBudgetItemId: "item-src",
              toBudgetItemId: "item-dest",
              amount: 20000,
            },
          },
        ] as unknown as never,
      } as unknown as never);

      vi.mocked(prisma.intelligenceCard.updateMany).mockResolvedValue({
        count: 1,
      });

      // Simulate failure during ledger creation (e.g. database error)
      vi.mocked(prisma.financialLedgerRecord.create).mockRejectedValueOnce(
        new Error("Database write conflict on financial ledger"),
      );

      await expect(
        processHumanApproval({
          tenantId,
          userId,
          cardId: "card-reallocate-fail",
          decision: "approve",
        }),
      ).rejects.toThrow("Database write conflict on financial ledger");
    });
  });
});
