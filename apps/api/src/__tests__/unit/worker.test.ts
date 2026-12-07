import { describe, it, expect, vi, beforeEach } from "vitest";
import { Job, Worker } from "bullmq";
import { generateLienWaiverPdf } from "@/common/integrations/pdf-generator.js";
import { prisma } from "@pillar/database";

// Mock external dependencies
vi.mock("bullmq", () => {
  return {
    Queue: vi.fn(function (_name, _options) {
      return {
        add: vi.fn().mockResolvedValue({ id: "job-mock-1" }),
        addBulk: vi.fn().mockResolvedValue([]),
      };
    }),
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
  redis: {
    publish: vi.fn().mockResolvedValue(1),
  },
  createRedisConnection: vi.fn().mockReturnValue({ disconnect: vi.fn() }),
}));

vi.mock("../../common/integrations/notifications.js", () => ({
  processNotificationsWork: vi.fn().mockResolvedValue(true),
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

vi.mock("../../modules/budget/services/budget.service.js", () => ({
  bulkCreateBudgetItems: vi.fn().mockResolvedValue({ count: 2 }),
}));

vi.mock("../../common/services/email.service.js", () => ({
  emailService: {
    sendNotificationEmail: vi.fn().mockResolvedValue({ success: true }),
    sendInvitationEmail: vi.fn().mockResolvedValue({ success: true }),
    sendPasswordResetEmail: vi.fn().mockResolvedValue({ success: true }),
    close: vi.fn(),
  },
}));

vi.mock("../../common/services/pdf.service.js", () => ({
  pdfService: {
    processPdfJob: vi.fn().mockResolvedValue({
      success: true,
      documentUrl: "http://s3.local/pdf-job.pdf",
      filename: "pdf-job.pdf",
    }),
  },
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
    erpConnection: {
      findFirst: vi.fn().mockResolvedValue({
        id: "conn-1",
        tenantId: "t1",
        provider: "quickbooks_online",
        status: "connected",
        lastSyncErrorCount: 0,
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    erpEntityMapping: {
      findFirst: vi.fn().mockResolvedValue({
        id: "map-1",
        tenantId: "t1",
        erpConnectionId: "conn-1",
        entityType: "invoice",
        internalId: "inv-internal-1",
        externalId: "inv-100",
      }),
      create: vi.fn().mockResolvedValue({ id: "map-1" }),
      update: vi.fn().mockResolvedValue({ id: "map-1" }),
    },
    erpSyncLog: {
      create: vi.fn().mockResolvedValue({ id: "log-1" }),
    },
    vendorInvoice: {
      findFirst: vi.fn().mockResolvedValue({
        id: "inv-internal-1",
        tenantId: "t1",
        invoiceNumber: "inv-100",
      }),
    },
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
      data: { type: "ALERT", tenantId: "t1" },
    } as Job;

    const result = await processor(job);
    expect(result).toEqual({ success: true });
  });

  it("should reject tenant-scoped jobs when tenantId is missing", async () => {
    const job = {
      id: "job-invalid-1",
      name: "generate-lien-waiver",
      data: { projectId: "p1", waiverId: "w1" },
    } as Job;

    await expect(processor(job)).rejects.toThrow(/missing or invalid tenantId/);
  });

  it("should reject tenant-scoped jobs when tenantId is empty or whitespace", async () => {
    const job = {
      id: "job-invalid-2",
      name: "send-email",
      data: { to: "test@example.com", tenantId: "   " },
    } as Job;

    await expect(processor(job)).rejects.toThrow(/missing or invalid tenantId/);
  });

  it("should allow run-compliance-scan without tenantId for global scans", async () => {
    const { runComplianceScan } =
      await import("../../modules/compliance/domain/compliance-scanner.rules.js");

    const job = {
      id: "job-compliance-global",
      name: "run-compliance-scan",
      data: {},
    } as Job;

    const result = await processor(job);
    expect(runComplianceScan).toHaveBeenCalled();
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

  it("should process run-compliance-scan job successfully for single tenant", async () => {
    const { runComplianceScan } =
      await import("../../modules/compliance/domain/compliance-scanner.rules.js");
    const { tenantContext } = await import("@pillar/database");

    const job = {
      id: "job-compliance-1",
      name: "run-compliance-scan",
      data: { tenantId: "t1" },
    } as Job;

    const result = await processor(job);

    expect(tenantContext.run).toHaveBeenCalledWith(
      { tenantId: "t1" },
      expect.any(Function),
    );
    expect(runComplianceScan).toHaveBeenCalledWith(expect.anything(), "t1");
    expect(result).toEqual({ success: true });
  });

  it("should process global run-compliance-scan job across all tenants with tenantContext.run", async () => {
    const { runComplianceScan } =
      await import("../../modules/compliance/domain/compliance-scanner.rules.js");
    const { tenantContext } = await import("@pillar/database");

    vi.mocked(prisma.tenant.findMany).mockResolvedValueOnce([
      { id: "tenant-a" },
      { id: "tenant-b" },
    ] as never);

    const job = {
      id: "job-compliance-global",
      name: "run-compliance-scan",
      data: {},
    } as Job;

    const result = await processor(job);

    expect(prisma.tenant.findMany).toHaveBeenCalledWith({
      select: { id: true },
    });
    expect(tenantContext.run).toHaveBeenCalledWith(
      { tenantId: "tenant-a" },
      expect.any(Function),
    );
    expect(tenantContext.run).toHaveBeenCalledWith(
      { tenantId: "tenant-b" },
      expect.any(Function),
    );
    expect(runComplianceScan).toHaveBeenCalledWith(
      expect.anything(),
      "tenant-a",
    );
    expect(runComplianceScan).toHaveBeenCalledWith(
      expect.anything(),
      "tenant-b",
    );
    expect(result).toEqual({ success: true });
  });

  it("should isolate tenant failures during global compliance scan and continue processing other tenants", async () => {
    const { runComplianceScan } =
      await import("../../modules/compliance/domain/compliance-scanner.rules.js");
    const { tenantContext } = await import("@pillar/database");

    vi.mocked(prisma.tenant.findMany).mockResolvedValueOnce([
      { id: "tenant-ok-1" },
      { id: "tenant-fail" },
      { id: "tenant-ok-2" },
    ] as never);

    vi.mocked(runComplianceScan).mockImplementation(
      async (_prisma, tenantId) => {
        if (tenantId === "tenant-fail") {
          throw new Error("Database timeout for tenant-fail");
        }
        return {
          alertsCreated: 2,
          alertsUpdated: 1,
          totalScanned: 10,
          highSeverityCount: 1,
        };
      },
    );

    const job = {
      id: "job-compliance-isolated",
      name: "run-compliance-scan",
      data: {},
    } as Job;

    const result = await processor(job);

    expect(tenantContext.run).toHaveBeenCalledWith(
      { tenantId: "tenant-ok-1" },
      expect.any(Function),
    );
    expect(tenantContext.run).toHaveBeenCalledWith(
      { tenantId: "tenant-fail" },
      expect.any(Function),
    );
    expect(tenantContext.run).toHaveBeenCalledWith(
      { tenantId: "tenant-ok-2" },
      expect.any(Function),
    );

    // Job finishes gracefully with success: true despite single-tenant error
    expect(result).toEqual({ success: true });
  });

  it("should process global compliance scan with custom COMPLIANCE_SCAN_CONCURRENCY", async () => {
    const { runComplianceScan } =
      await import("../../modules/compliance/domain/compliance-scanner.rules.js");

    process.env.COMPLIANCE_SCAN_CONCURRENCY = "2";

    vi.mocked(prisma.tenant.findMany).mockResolvedValueOnce([
      { id: "t-1" },
      { id: "t-2" },
      { id: "t-3" },
      { id: "t-4" },
    ] as never);

    const job = {
      id: "job-compliance-custom-concurrency",
      name: "run-compliance-scan",
      data: {},
    } as Job;

    const result = await processor(job);
    expect(result).toEqual({ success: true });
    expect(runComplianceScan).toHaveBeenCalledTimes(4);

    delete process.env.COMPLIANCE_SCAN_CONCURRENCY;
  });

  it("should process reconcile-erp-webhook job successfully", async () => {
    const job = {
      id: "job-erp-1",
      name: "reconcile-erp-webhook",
      data: {
        tenantId: "t1",
        erpConnectionId: "conn-1",
        provider: "quickbooks_online",
        entityType: "invoice",
        externalId: "inv-100",
      },
    } as Job;

    const result = await processor(job);

    expect(prisma.erpConnection.updateMany).toHaveBeenCalledWith({
      where: { id: "conn-1", tenantId: "t1" },
      data: expect.objectContaining({
        lastSyncStatus: "success",
      }),
    });
    expect(result).toEqual({ success: true });
  });

  it("should process generate-pdf job successfully", async () => {
    const { pdfService } = await import("../../common/services/pdf.service.js");

    const job = {
      id: "job-pdf-exec-1",
      name: "generate-pdf",
      data: {
        documentType: "lien-waiver",
        tenantId: "t1",
        recordId: "w1",
        data: { projectId: "p1", type: "Conditional", amount: 2500 },
      },
    } as Job;

    const result = await processor(job);

    expect(pdfService.processPdfJob).toHaveBeenCalledWith(job.data);
    expect(result).toEqual({ success: true });
  });

  it("should process send-email job successfully", async () => {
    const { emailService } =
      await import("../../common/services/email.service.js");

    const job = {
      id: "job-email-exec-1",
      name: "send-email",
      data: {
        to: "worker@pillar.build",
        recipientName: "Worker Bob",
        title: "Site Notice",
        message: "Report to Gate 2.",
        tenantId: "t1",
      },
    } as Job;

    const result = await processor(job);

    expect(emailService.sendNotificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "worker@pillar.build",
        recipientName: "Worker Bob",
        title: "Site Notice",
        message: "Report to Gate 2.",
      }),
    );
    expect(result).toEqual({ success: true });
  });

  it("should process invitation-email job successfully", async () => {
    const { emailService } =
      await import("../../common/services/email.service.js");

    const job = {
      id: "job-invitation-email-1",
      name: "invitation-email",
      data: {
        tenantId: "tenant-invite-123",
        userId: "user-inviter-456",
        to: "invitee@subcontractor.com",
        recipientName: undefined,
        inviterName: "Alice Project Lead",
        tenantName: "Apex Construction",
        role: "SUBCONTRACTOR",
        inviteUrl: "https://pillar.build/invite/mock-token-xyz",
        expiresAt: "2026-12-07T00:00:00.000Z",
      },
    } as Job;

    const result = await processor(job);

    expect(emailService.sendInvitationEmail).toHaveBeenCalledWith({
      to: "invitee@subcontractor.com",
      recipientName: undefined,
      inviterName: "Alice Project Lead",
      tenantName: "Apex Construction",
      role: "SUBCONTRACTOR",
      inviteUrl: "https://pillar.build/invite/mock-token-xyz",
      expiresAt: "2026-12-07T00:00:00.000Z",
    });
    expect(result).toEqual({ success: true });
  });

  it("should process bulk-import-budget job and publish to user and tenant channels with notification", async () => {
    const { redis } = await import("../../common/redis.js");
    const { bulkCreateBudgetItems } =
      await import("../../modules/budget/services/budget.service.js");
    const { notifyUsers } =
      await import("../../common/integrations/notifications.js");

    const updateProgressMock = vi.fn().mockResolvedValue(true);
    const job = {
      id: "job-budget-bulk-1",
      name: "bulk-import-budget",
      data: {
        tenantId: "t1",
        userId: "u1",
        projectId: "p1",
        items: [
          { description: "Framing", estimatedCost: 10000 },
          { description: "Drywall", estimatedCost: 5000 },
        ],
      },
      updateProgress: updateProgressMock,
    } as unknown as Job;

    const result = await processor(job);

    expect(bulkCreateBudgetItems).toHaveBeenCalledWith(
      "t1",
      "p1",
      job.data.items,
    );
    expect(updateProgressMock).toHaveBeenCalledWith(10);
    expect(updateProgressMock).toHaveBeenCalledWith(100);

    // Verify targeted user channel and tenant channels were published to
    expect(redis.publish).toHaveBeenCalledWith(
      "user:notifications:u1",
      expect.stringContaining('"type":"BULK_IMPORT_COMPLETED"'),
    );
    expect(redis.publish).toHaveBeenCalledWith(
      "user:notifications:t1",
      expect.stringContaining('"type":"BULK_IMPORT_COMPLETED"'),
    );
    expect(redis.publish).toHaveBeenCalledWith(
      "tenant:notifications:t1",
      expect.stringContaining('"type":"BULK_IMPORT_COMPLETED"'),
    );

    // Verify in-app notification record was queued
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        tenantId: "t1",
        userIds: ["u1"],
        type: "BULK_IMPORT_COMPLETED",
        link: "/projects/p1/budget",
      }),
    );

    expect(result).toEqual({ success: true });
  });

  it("should process bulk-import-budget job without userId and publish to tenant channel gracefully", async () => {
    const { redis } = await import("../../common/redis.js");
    const { notifyUsers } =
      await import("../../common/integrations/notifications.js");

    vi.clearAllMocks();

    const updateProgressMock = vi.fn().mockResolvedValue(true);
    const job = {
      id: "job-budget-bulk-no-user",
      name: "bulk-import-budget",
      data: {
        tenantId: "t1",
        projectId: "p1",
        items: [{ description: "Concrete", estimatedCost: 20000 }],
      },
      updateProgress: updateProgressMock,
    } as unknown as Job;

    const result = await processor(job);

    expect(redis.publish).toHaveBeenCalledWith(
      "user:notifications:t1",
      expect.stringContaining('"type":"BULK_IMPORT_COMPLETED"'),
    );
    expect(redis.publish).toHaveBeenCalledWith(
      "tenant:notifications:t1",
      expect.stringContaining('"type":"BULK_IMPORT_COMPLETED"'),
    );
    // User-specific notification is not queued when userId is missing
    expect(notifyUsers).not.toHaveBeenCalled();

    expect(result).toEqual({ success: true });
  });

  it("should handle unknown job types gracefully when tenantId is provided", async () => {
    const job = {
      id: "job-unknown",
      name: "non-existent-job",
      data: { tenantId: "t1" },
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

  it("should throw on failed send-email and invitation-email deliveries to trigger BullMQ retries and DLQ", async () => {
    const { emailService } =
      await import("../../common/services/email.service.js");

    vi.mocked(emailService.sendNotificationEmail).mockResolvedValueOnce({
      success: false,
      error: "SMTP 421 Service temporarily unavailable",
    });

    await expect(
      processor({
        id: "job-email-retry-1",
        name: "send-email",
        data: {
          to: "worker@pillar.build",
          title: "Urgent Notice",
          message: "Body",
          tenantId: "t1",
        },
      } as Job),
    ).rejects.toThrow(/SMTP 421/);

    vi.mocked(emailService.sendInvitationEmail).mockResolvedValueOnce({
      success: false,
      error: "SMTP 550 Relay error",
    });

    await expect(
      processor({
        id: "job-invite-retry-1",
        name: "invitation-email",
        data: {
          tenantId: "t1",
          to: "invitee@pillar.build",
          tenantName: "Acme",
          role: "member",
          inviteUrl: "https://pillar.build/invite/abc",
        },
      } as Job),
    ).rejects.toThrow(/SMTP 550/);
  });

  it("should process password-reset-email job and throw on delivery failure", async () => {
    const { emailService } =
      await import("../../common/services/email.service.js");

    const ok = await processor({
      id: "job-pwd-reset-1",
      name: "password-reset-email",
      data: {
        to: "user@pillar.build",
        recipientName: "Alex",
        resetToken: "reset-tok-123",
      },
    } as Job);

    expect(ok).toEqual({ success: true });
    expect(emailService.sendPasswordResetEmail).toHaveBeenCalledWith({
      to: "user@pillar.build",
      recipientName: "Alex",
      resetToken: "reset-tok-123",
    });

    vi.mocked(emailService.sendPasswordResetEmail).mockResolvedValueOnce({
      success: false,
      error: "Resend API error (502)",
    });

    await expect(
      processor({
        id: "job-pwd-reset-fail",
        name: "password-reset-email",
        data: {
          to: "user@pillar.build",
          resetToken: "reset-tok-456",
        },
      } as Job),
    ).rejects.toThrow(/Resend API error/);
  });
});
