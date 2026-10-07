/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { SCHEDULED_JOBS } from "@/common/schedulers.js";

const { mockArchiveAllTenants } = vi.hoisted(() => ({
  mockArchiveAllTenants: vi.fn().mockResolvedValue({
    totalTenants: 5,
    processedTenants: 5,
    failedTenants: 0,
    totalArchived: 150,
    totalPruned: 150,
    totalBytesCompressed: 45000,
    dryRun: false,
    durationMs: 320,
    results: [],
  }),
}));

// Mock BullMQ Worker and Queue so importing worker.ts doesn't start real background listeners
vi.mock("bullmq", async (importOriginal) => {
  const actual = await importOriginal<typeof import("bullmq")>();
  function MockWorker() {
    return {
      on: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }
  function MockQueue() {
    return {
      add: vi.fn().mockResolvedValue({ id: "mock-job" }),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }
  return {
    ...actual,
    Worker: vi.fn().mockImplementation(MockWorker),
    Queue: vi.fn().mockImplementation(MockQueue),
  };
});

// Mock Redis connection
vi.mock("@/common/redis.js", () => {
  const mockRedisClient = {
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
    disconnect: vi.fn(),
    on: vi.fn(),
  };
  return {
    redis: mockRedisClient,
    createRedisConnection: vi.fn().mockReturnValue(mockRedisClient),
  };
});

// Mock Database
vi.mock("@pillar/database", () => ({
  prisma: {
    tenant: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    systemAuditLog: {
      findMany: vi.fn().mockResolvedValue([]),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  },
  tenantContext: {
    run: vi.fn((_ctx: any, callback: () => any) => callback()),
  },
}));

vi.mock("@/modules/audit/services/audit-archival.service.js", () => ({
  AuditArchivalService: {
    archiveAllTenantsAuditLogs: mockArchiveAllTenants,
  },
}));

// Mock Schedulers
vi.mock("@/common/schedulers.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/common/schedulers.js")>();
  return {
    ...actual,
    registerRecurringJobs: vi.fn().mockResolvedValue(undefined),
  };
});

describe("BullMQ Worker: Global Job Authorization & Audit Log Archival (Bug 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers SCHEDULED_JOBS.ARCHIVE_AUDIT_LOGS in GLOBAL_JOB_TYPES", async () => {
    const { GLOBAL_JOB_TYPES } = await import("@/worker.js");

    expect(GLOBAL_JOB_TYPES.has(SCHEDULED_JOBS.ARCHIVE_AUDIT_LOGS)).toBe(true);
    expect(GLOBAL_JOB_TYPES.has("archive-audit-logs")).toBe(true);
    expect(GLOBAL_JOB_TYPES.has(SCHEDULED_JOBS.CLEANUP_EXPIRED_TOKENS)).toBe(
      true,
    );
    expect(GLOBAL_JOB_TYPES.has(SCHEDULED_JOBS.PRECOMPUTE_ANALYTICS)).toBe(
      true,
    );
    expect(GLOBAL_JOB_TYPES.has("run-compliance-scan")).toBe(true);
  });

  it("successfully processes archive-audit-logs job without tenantId", async () => {
    const { jobProcessor } = await import("@/worker.js");

    const mockJob = {
      id: "job-audit-archive-test-1",
      name: SCHEDULED_JOBS.ARCHIVE_AUDIT_LOGS,
      queueName: "system",
      data: {}, // No tenantId provided
    } as any;

    const result = await jobProcessor(mockJob);

    expect(result).toEqual({ success: true });
    expect(mockArchiveAllTenants).toHaveBeenCalledTimes(1);
  });

  it("strictly REJECTS tenant-scoped job when tenantId is missing", async () => {
    const { jobProcessor } = await import("@/worker.js");

    const mockTenantJob = {
      id: "job-tenant-scoped-invalid",
      name: "process-notifications",
      queueName: "notifications",
      data: { type: "task-assigned" }, // Missing tenantId
    } as any;

    await expect(jobProcessor(mockTenantJob)).rejects.toThrow(
      /rejected: missing or invalid tenantId/,
    );
  });

  it("strictly REJECTS unknown job type when tenantId is missing", async () => {
    const { jobProcessor } = await import("@/worker.js");

    const mockUnknownJob = {
      id: "job-unknown-no-tenant",
      name: "unregistered-maintenance-task",
      queueName: "system",
      data: {}, // Missing tenantId
    } as any;

    await expect(jobProcessor(mockUnknownJob)).rejects.toThrow(
      /rejected: missing or invalid tenantId/,
    );
  });
});
