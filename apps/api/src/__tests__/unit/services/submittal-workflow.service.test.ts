/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as SubmittalWorkflowService from "@/modules/submittals/services/submittal-workflow.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      submittal: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      submittalApprovalStep: {
        createMany: vi.fn(),
        update: vi.fn(),
      },
      submittalAttachment: {
        createMany: vi.fn(),
      },
      submittalDistribution: {
        create: vi.fn(),
        findFirst: vi.fn(),
        delete: vi.fn(),
      },
      notification: {
        createMany: vi.fn(),
      },
      notificationPreference: {
        findUnique: vi.fn(),
      },
    },
  };
});

describe("Submittal Workflow Service", () => {
  const tenantId = "tenant-123";
  const userId = "user-456";
  const submittalId = "submittal-789";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("submitSubmittal", () => {
    it("should initialize approval steps and set status to submitted when submitting draft", async () => {
      vi.mocked(prisma.submittal.findFirst).mockResolvedValue({
        id: submittalId,
        tenantId,
        projectId: "proj-1",
        title: "Structural Steel Shop Drawings",
        submittalNumber: "SUB-001",
        status: "draft",
        assignedToId: "user-reviewer",
        approvalSteps: [],
      } as any);

      vi.mocked(prisma.submittalApprovalStep.createMany).mockResolvedValue({
        count: 3,
      } as any);

      vi.mocked(prisma.submittal.update).mockResolvedValue({
        id: submittalId,
        status: "submitted",
        ballInCourt: "contractor",
        dateSubmitted: new Date(),
      } as any);

      const result = await SubmittalWorkflowService.submitSubmittal(
        submittalId,
        tenantId,
        userId,
      );

      expect(result.data).toBeDefined();
      expect(prisma.submittalApprovalStep.createMany).toHaveBeenCalledTimes(1);
      expect(prisma.submittal.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: submittalId },
          data: expect.objectContaining({
            status: "submitted",
            ballInCourt: "contractor",
          }),
        }),
      );
    });

    it("should return error if submittal is already submitted", async () => {
      vi.mocked(prisma.submittal.findFirst).mockResolvedValue({
        id: submittalId,
        tenantId,
        status: "open",
        approvalSteps: [],
      } as any);

      const result = await SubmittalWorkflowService.submitSubmittal(
        submittalId,
        tenantId,
        userId,
      );

      expect(result.error).toBe("INVALID_STATE");
    });
  });

  describe("takeApprovalAction", () => {
    it("should advance to next step when current step is approved", async () => {
      const stepId = "step-1";
      vi.mocked(prisma.submittal.findFirst).mockResolvedValue({
        id: submittalId,
        tenantId,
        projectId: "proj-1",
        title: "Concrete Mix Specs",
        submittalNumber: "SUB-002",
        status: "open",
        ballInCourt: "contractor",
        approvalSteps: [
          {
            id: stepId,
            stepNumber: 1,
            role: "contractor",
            status: "under_review",
            assigneeId: userId,
          },
          {
            id: "step-2",
            stepNumber: 2,
            role: "architect",
            status: "pending",
            assigneeId: "arch-1",
          },
        ],
        creator: { id: "creator-1", name: "John Builder" },
      } as any);

      vi.mocked(prisma.submittalApprovalStep.update).mockResolvedValue(
        {} as any,
      );
      vi.mocked(prisma.submittal.update).mockResolvedValue({
        id: submittalId,
        status: "under_review",
        ballInCourt: "architect",
      } as any);

      const result = await SubmittalWorkflowService.takeApprovalAction(
        submittalId,
        stepId,
        tenantId,
        userId,
        { action: "approve", comments: "Looks good" },
      );

      expect(result.data).toBeDefined();
      expect(prisma.submittalApprovalStep.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: stepId },
          data: expect.objectContaining({
            status: "approved",
            comments: "Looks good",
          }),
        }),
      );
      expect(prisma.submittalApprovalStep.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "step-2" },
          data: expect.objectContaining({ status: "under_review" }),
        }),
      );
    });

    it("should mark submittal as approved on final step approval", async () => {
      const stepId = "step-2";
      vi.mocked(prisma.submittal.findFirst).mockResolvedValue({
        id: submittalId,
        tenantId,
        projectId: "proj-1",
        title: "HVAC Unit Specs",
        submittalNumber: "SUB-003",
        status: "under_review",
        ballInCourt: "architect",
        approvalSteps: [
          {
            id: "step-1",
            stepNumber: 1,
            role: "contractor",
            status: "approved",
          },
          {
            id: stepId,
            stepNumber: 2,
            role: "architect",
            status: "under_review",
          },
        ],
        creator: { id: "creator-1", name: "John Builder" },
      } as any);

      vi.mocked(prisma.submittalApprovalStep.update).mockResolvedValue(
        {} as any,
      );
      vi.mocked(prisma.submittal.update).mockResolvedValue({
        id: submittalId,
        status: "approved",
        ballInCourt: "architect",
      } as any);

      const result = await SubmittalWorkflowService.takeApprovalAction(
        submittalId,
        stepId,
        tenantId,
        userId,
        { action: "approve", officialResponse: "Approved for fabrication" },
      );

      expect(result.data).toBeDefined();
      expect(prisma.submittal.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "approved" }),
        }),
      );
    });
  });

  describe("createRevision", () => {
    it("should create a new submittal revision with incremented revision number", async () => {
      vi.mocked(prisma.submittal.findFirst).mockResolvedValue({
        id: submittalId,
        tenantId,
        projectId: "proj-1",
        submittalNumber: "SUB-001",
        title: "Curtain Wall Mockup",
        type: "mockup",
        status: "revise_and_resubmit",
        priority: "high",
        assignedToId: "user-1",
        revisionNumber: 1,
        dueDate: new Date(),
        attachments: [
          {
            fileName: "spec.pdf",
            fileUrl: "/path",
            fileType: "pdf",
            fileSize: 1024,
          },
        ],
      } as any);

      vi.mocked(prisma.submittal.create).mockResolvedValue({
        id: "submittal-rev-2",
        submittalNumber: "SUB-001.R2",
        revisionNumber: 2,
        previousSubmittalId: submittalId,
        status: "draft",
      } as any);

      const result = await SubmittalWorkflowService.createRevision(
        submittalId,
        tenantId,
        userId,
        "Updated dimensions per architect feedback",
      );

      expect(result.data).toBeDefined();
      expect(prisma.submittal.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            submittalNumber: "SUB-001.R2",
            revisionNumber: 2,
            previousSubmittalId: submittalId,
            status: "draft",
          }),
        }),
      );
    });
  });

  describe("removeDistribution", () => {
    it("scopes submittalDistribution deletion by id and tenantId", async () => {
      const distId = "dist-1";
      vi.mocked(prisma.submittalDistribution.findFirst).mockResolvedValue({
        id: distId,
        tenantId,
      } as any);
      vi.mocked(prisma.submittalDistribution.delete).mockResolvedValue({
        id: distId,
      } as any);

      const result = await SubmittalWorkflowService.removeDistribution(
        distId,
        tenantId,
      );

      expect(result).toEqual({ data: true });
      expect(prisma.submittalDistribution.delete).toHaveBeenCalledWith({
        where: { id: distId, tenantId },
      });
    });
  });
});
