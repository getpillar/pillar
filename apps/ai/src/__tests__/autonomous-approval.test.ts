import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      intelligenceCard: {
        create: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      task: {
        updateMany: vi.fn(),
      },
      purchaseOrder: {
        updateMany: vi.fn(),
      },
      rFI: {
        updateMany: vi.fn(),
      },
    },
  };
});

vi.mock("../common/redis.js", () => {
  return {
    redis: {
      publish: vi.fn().mockResolvedValue(1),
    },
  };
});

import { prisma } from "@pillar/database";
import {
  shouldRequireHumanApproval,
  evaluateAndProcessAutonomousAction,
  processHumanApproval,
} from "../domain/autonomous-approval.service.js";
import { evaluateAutonomousActionTool } from "../mastra/tools/evaluate-autonomous-action.tool.js";

describe("Autonomous Agent Approval Workflows Unit Tests (Phase 4 Task 5)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";
  const userId = "user-pm-999";

  beforeEach(() => {
    vi.resetAllMocks();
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
});
