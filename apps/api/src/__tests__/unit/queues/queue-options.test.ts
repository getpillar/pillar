import { describe, it, expect, vi } from "vitest";
import type { QueueOptions } from "bullmq";
import type { PrismaClient } from "@pillar/database";

// Spy on Queue constructor to inspect options passed to BullMQ queues
const capturedQueueConfigs = new Map<string, QueueOptions>();

vi.mock("bullmq", () => {
  return {
    Queue: vi.fn(function (name: string, options: QueueOptions) {
      capturedQueueConfigs.set(name, options);
      return {
        name,
        opts: options,
        add: vi.fn().mockResolvedValue({ id: "mock-job-id" }),
        addBulk: vi.fn().mockResolvedValue([]),
      };
    }),
  };
});

vi.mock("@/common/redis.js", () => ({
  createRedisConnection: vi.fn().mockReturnValue({
    disconnect: vi.fn(),
    on: vi.fn(),
  }),
}));

describe("STG-2: BullMQ Queue Options and Job Retention Policies", () => {
  it("should configure DEFAULT_JOB_OPTIONS with removeOnFail capped at 100 and removeOnComplete capped at 500", async () => {
    const { DEFAULT_JOB_OPTIONS } = await import("@/common/queues.js");

    expect(DEFAULT_JOB_OPTIONS).toBeDefined();
    expect(DEFAULT_JOB_OPTIONS.removeOnFail).toEqual({
      count: 100,
      age: 7 * 24 * 3600,
    });
    expect(DEFAULT_JOB_OPTIONS.removeOnComplete).toEqual({
      count: 500,
      age: 24 * 3600,
    });
  });

  it("should initialize all API BullMQ queues with defaultJobOptions containing removeOnFail: { count: 100 }", async () => {
    const queues = await import("@/common/queues.js");

    const expectedQueues = [
      "notifications",
      "reports",
      "bulk-imports",
      "analytics",
      "system",
      "pillar-ai",
    ];

    for (const queueName of expectedQueues) {
      const config = capturedQueueConfigs.get(queueName);
      expect(
        config,
        `Queue ${queueName} should have been initialized`,
      ).toBeDefined();
      expect(
        config?.defaultJobOptions,
        `Queue ${queueName} must specify defaultJobOptions`,
      ).toBeDefined();
      expect(config?.defaultJobOptions?.removeOnFail).toEqual({
        count: 100,
        age: 7 * 24 * 3600,
      });
      expect(config?.defaultJobOptions?.removeOnComplete).toEqual({
        count: 500,
        age: 24 * 3600,
      });
    }

    // Verify queue objects are exported
    expect(queues.notificationsQueue).toBeDefined();
    expect(queues.reportsQueue).toBeDefined();
    expect(queues.bulkImportsQueue).toBeDefined();
    expect(queues.analyticsQueue).toBeDefined();
    expect(queues.systemQueue).toBeDefined();
    expect(queues.pillarAIQueue).toBeDefined();
  });

  it("should ensure PDF generation service enqueues jobs with removeOnFail: { count: 100 }", async () => {
    const { reportsQueue } = await import("@/common/queues.js");
    const { pdfService } = await import("@/common/services/pdf.service.js");

    const mockPayload = {
      tenantId: "t-1",
      documentType: "lien-waiver" as const,
      documentId: "doc-1",
      templateData: {},
    };

    await pdfService.queuePdfGeneration(mockPayload);

    expect(reportsQueue.add).toHaveBeenCalledWith(
      "generate-pdf",
      mockPayload,
      expect.objectContaining({
        removeOnFail: { count: 100 },
        removeOnComplete: true,
      }),
    );
  });

  it("should ensure notifyUsers enqueues jobs with removeOnFail: { count: 100 }", async () => {
    const { notificationsQueue } = await import("@/common/queues.js");
    const { notifyUsers } =
      await import("@/common/integrations/notifications.js");

    const mockNotifyInput = {
      tenantId: "tenant-1",
      userIds: ["user-1"],
      type: "system_alert",
      title: "Test Alert",
      message: "Test message body",
    };

    const mockPrisma = {} as unknown as PrismaClient;
    await notifyUsers(mockPrisma, mockNotifyInput);

    expect(notificationsQueue.add).toHaveBeenCalledWith(
      "process-notifications",
      mockNotifyInput,
      expect.objectContaining({
        removeOnFail: { count: 100 },
        removeOnComplete: true,
      }),
    );
  });
});
