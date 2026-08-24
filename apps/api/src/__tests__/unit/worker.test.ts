import { describe, it, expect, vi, beforeEach } from "vitest";
import { Job, Worker } from "bullmq";
import { generateLienWaiverPdf } from "@/common/integrations/pdf-generator.js";
import { prisma } from "@pillar/database";

// Mock external dependencies
vi.mock("bullmq", () => {
  return {
    Worker: vi.fn(function (_name, processor, _options) {
      return {
        on: vi.fn(),
        close: vi.fn(),
        // Expose processor for testing
        _processor: processor,
      };
    }),
  };
});

vi.mock("../../common/redis.js", () => ({
  createRedisConnection: vi.fn().mockReturnValue({ disconnect: vi.fn() }),
}));

vi.mock("../../common/integrations/notifications.js", () => ({
  processNotificationsWork: vi.fn().mockResolvedValue(true),
}));

vi.mock("../../common/integrations/pdf-generator.js", () => ({
  generateLienWaiverPdf: vi.fn().mockResolvedValue("http://s3.local/lien.pdf"),
  generateOwnerWeeklyReportPdf: vi
    .fn()
    .mockResolvedValue("http://s3.local/owner.pdf"),
}));

vi.mock("../../modules/analytics/services/forecaster.service.js", () => ({
  generateProjectForecast: vi.fn().mockResolvedValue(true),
}));

vi.mock("../../modules/analytics/services/risk-radar.service.js", () => ({
  generateRiskRadar: vi.fn().mockResolvedValue(true),
}));

vi.mock("../../modules/finance/services/cashflow.service.js", () => ({
  generateCashFlowForecast: vi.fn().mockResolvedValue(true),
}));

vi.mock("../../modules/compliance/domain/compliance-scanner.rules.js", () => ({
  runComplianceScan: vi.fn().mockResolvedValue({
    alertsCreated: 2,
    alertsUpdated: 1,
    totalScanned: 5,
    highSeverityCount: 2,
  }),
}));

vi.mock("@pillar/database", () => ({
  prisma: {
    lienWaiver: { updateMany: vi.fn() },
    ownerWeeklyReport: { updateMany: vi.fn() },
    tenant: { findMany: vi.fn().mockResolvedValue([{ id: "t1" }]) },
  },
  tenantContext: {
    run: vi.fn((_ctx, fn) => fn()),
  },
}));

describe("Background Job Processors (worker.ts)", () => {
  let processor: (job: Job) => Promise<{ success: boolean }>;

  beforeEach(async () => {
    vi.clearAllMocks();

    // We dynamically import worker.ts to capture the processor function registered with BullMQ
    // Need to reset modules to ensure the worker script re-executes
    vi.resetModules();
    await import("@/worker.js");

    const WorkerMock = vi.mocked(Worker);
    // The processor is passed as the second argument to the Worker constructor
    const firstCall = WorkerMock.mock.calls[0];
    if (!firstCall) {
      throw new Error("Worker constructor was not called");
    }
    processor = firstCall[1] as (job: Job) => Promise<{ success: boolean }>;
  });

  it("should process process-notifications job successfully", async () => {
    const job = {
      id: "job-1",
      name: "process-notifications",
      data: { type: "ALERT" },
    } as Job;

    const result = await processor(job);
    expect(result).toEqual({ success: true });
  });

  it("should generate lien waiver and update database with tenantId scoping", async () => {
    const job = {
      id: "job-2",
      name: "generate-lien-waiver",
      data: {
        tenantId: "t1",
        projectId: "p1",
        waiverId: "w1",
        type: "CONDITIONAL",
        amount: 1500.5,
      },
    } as Job;

    const result = await processor(job);

    expect(generateLienWaiverPdf).toHaveBeenCalledWith({
      tenantId: "t1",
      projectId: "p1",
      waiverId: "w1",
      type: "CONDITIONAL",
      amount: 1500.5,
    });

    expect(prisma.lienWaiver.updateMany).toHaveBeenCalledWith({
      where: { id: "w1", tenantId: "t1" },
      data: {
        documentUrl: "http://s3.local/lien.pdf",
        status: "PENDING_SIGNATURE",
      },
    });

    expect(result).toEqual({ success: true });
  });

  it("should generate owner weekly report and update database with tenantId scoping", async () => {
    const job = {
      id: "job-owner-1",
      name: "generate-owner-report",
      data: {
        tenantId: "t1",
        projectId: "p1",
        reportId: "r1",
        startDate: "2026-01-01",
        endDate: "2026-01-07",
      },
    } as Job;

    const result = await processor(job);

    expect(prisma.ownerWeeklyReport.updateMany).toHaveBeenCalledWith({
      where: { id: "r1", tenantId: "t1" },
      data: {
        documentUrl: "http://s3.local/owner.pdf",
        status: "COMPLETED",
      },
    });

    expect(result).toEqual({ success: true });
  });

  it("should process run-compliance-scan job successfully", async () => {
    const { runComplianceScan } =
      await import("../../modules/compliance/domain/compliance-scanner.rules.js");

    const job = {
      id: "job-compliance-1",
      name: "run-compliance-scan",
      data: { tenantId: "t1" },
    } as Job;

    const result = await processor(job);

    expect(runComplianceScan).toHaveBeenCalledWith(expect.anything(), "t1");
    expect(result).toEqual({ success: true });
  });

  it("should handle unknown job types gracefully", async () => {
    const job = {
      id: "job-unknown",
      name: "non-existent-job",
      data: {},
    } as Job;

    // Dynamically import logger to get the instance used by worker.ts
    const { logger: workerLogger } = await import("@/common/logger.js");
    const loggerSpy = vi
      .spyOn(workerLogger, "warn")
      .mockImplementation(() => {});

    const result = await processor(job);

    expect(loggerSpy).toHaveBeenCalledWith(
      "[Worker] Unknown job type: non-existent-job",
    );
    expect(result).toEqual({ success: true }); // It doesn't crash
  });
});
