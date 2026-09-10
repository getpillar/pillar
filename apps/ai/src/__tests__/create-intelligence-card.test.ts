import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockPrisma, mockDispatchNotification } = vi.hoisted(() => {
  const mockDb = {
    intelligenceCard: {
      create: vi.fn(),
    },
  };

  const mockDispatch = vi.fn();

  return { mockPrisma: mockDb, mockDispatchNotification: mockDispatch };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
  Prisma: {
    InputJsonValue: {},
  },
}));

vi.mock("../common/redis.js", () => ({
  redis: {
    publish: vi.fn().mockResolvedValue(1),
  },
  createRedisConnection: vi.fn().mockReturnValue({}),
}));

vi.mock("../domain/intelligence-card-notification.service.js", () => ({
  dispatchIntelligenceCardNotification: mockDispatchNotification,
}));

import { createIntelligenceCardTool } from "../mastra/tools/create-intelligence-card.tool.js";

describe("createIntelligenceCardTool Unit Tests (Phase 2 Task 2.3)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
    mockDispatchNotification.mockResolvedValue({
      queued: true,
      recipientCount: 2,
      priority: "high",
      cardId: "card-new-123",
    });
  });

  it("should create an Intelligence Card and trigger proactive notification dispatch", async () => {
    const mockCreatedCard = {
      id: "card-new-123",
      tenantId,
      projectId,
      cardType: "SCHEDULE_IMPACT",
      title: "Drywall Subcontractor Delay",
      severity: "high",
      summary: "Potential 5-day slippage on interior fit-out.",
      status: "pending_review",
      createdAt: new Date("2026-09-10T10:00:00Z"),
      expiresAt: new Date("2026-09-17T10:00:00Z"),
    };

    mockPrisma.intelligenceCard.create.mockResolvedValue(mockCreatedCard);

    const executeFn = createIntelligenceCardTool.execute!;
    const result = (await executeFn(
      {
        tenantId,
        projectId,
        cardType: "SCHEDULE_IMPACT",
        title: "Drywall Subcontractor Delay",
        severity: "high",
        summary: "Potential 5-day slippage on interior fit-out.",
        analysis: { delayDays: 5 },
        recommendedActions: [
          {
            actionId: "act-1",
            label: "Resequence Painting and Flooring",
            type: "RESEQUENCE_SCHEDULE",
            estimatedCost: 0,
            estimatedScheduleImpactDays: 2,
            riskLevel: "medium",
            payload: {},
          },
        ],
        expiresInDays: 7,
      },
      {} as never,
    )) as { cardId: string; status: string };

    expect(result.cardId).toBe("card-new-123");
    expect(result.status).toBe("pending_review");

    // Verify DB creation
    expect(mockPrisma.intelligenceCard.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId,
        projectId,
        title: "Drywall Subcontractor Delay",
        severity: "high",
        status: "pending_review",
      }),
    });

    // Verify Notification Dispatch
    expect(mockDispatchNotification).toHaveBeenCalledWith({
      tenantId,
      projectId,
      cardId: "card-new-123",
      title: "Drywall Subcontractor Delay",
      summary: "Potential 5-day slippage on interior fit-out.",
      severity: "high",
      cardType: "SCHEDULE_IMPACT",
      isApprovalRequired: false,
    });
  });

  it("should reject creation when recommended action violates security policy", async () => {
    const executeFn = createIntelligenceCardTool.execute!;
    const result = (await executeFn(
      {
        tenantId,
        projectId,
        cardType: "MALICIOUS_CARD",
        title: "Bad Action",
        severity: "critical",
        summary: "Testing disallowed action",
        analysis: {},
        recommendedActions: [
          {
            actionId: "act-bad",
            label: "Delete All Data",
            type: "DISALLOWED_ACTION_TYPE" as never,
            estimatedCost: 0,
            estimatedScheduleImpactDays: 0,
            riskLevel: "critical",
            payload: {},
          },
        ],
      },
      {} as never,
    )) as { error?: boolean; message?: string };

    expect(result.error).toBe(true);
    expect(result.message).toMatch(
      /Invalid enum value|Tool input validation failed/,
    );
    expect(mockPrisma.intelligenceCard.create).not.toHaveBeenCalled();
    expect(mockDispatchNotification).not.toHaveBeenCalled();
  });
});
