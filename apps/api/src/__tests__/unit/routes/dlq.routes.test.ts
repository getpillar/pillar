import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { dlqRoutes } from "@/modules/queues/routes/dlq.routes.js";
import { dlqService } from "@/common/services/dlq.service.js";

vi.mock("@/common/services/dlq.service.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/common/services/dlq.service.js")>();
  return {
    ...actual,
    dlqService: {
      listDlqJobs: vi.fn(),
      listDlqAlerts: vi.fn(),
      replayFailedJob: vi.fn(),
      replayFailedJobs: vi.fn(),
      discardFailedJob: vi.fn(),
    },
  };
});

describe("DLQ Inspection & Replay Routes (/api/v1/queues/dlq)", () => {
  let app: FastifyInstance;
  let currentRole: Role;
  let currentTenantId: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;
    currentTenantId = "11111111-1111-1111-1111-111111111111";

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.addHook("preHandler", async (request) => {
      request.tenantId = currentTenantId;
      request.userId = "22222222-2222-2222-2222-222222222222";
      request.userRole = currentRole;
    });
    await app.register(errorHandler);
    await app.register(dlqRoutes, { prefix: "/queues" });
    await app.ready();
  });

  it("allows Admin/Owner to list tenant-scoped DLQ jobs", async () => {
    vi.mocked(dlqService.listDlqJobs).mockResolvedValueOnce({
      jobs: [],
      total: 0,
      page: 1,
      limit: 20,
      queueCounts: { system: { failed: 0, waiting: 0, active: 0 } },
    });

    const res = await app.inject({
      method: "GET",
      url: "/queues/dlq?queueName=system&exhaustedOnly=true",
    });

    expect(res.statusCode).toBe(200);
    expect(dlqService.listDlqJobs).toHaveBeenCalledWith({
      tenantId: currentTenantId,
      queueName: "system",
      exhaustedOnly: true,
      page: 1,
      limit: 20,
    });
  });

  it("denies Manager, Member, and Viewer roles with 403 Forbidden", async () => {
    for (const deniedRole of [Role.Manager, Role.Member, Role.Viewer]) {
      currentRole = deniedRole;

      const res = await app.inject({
        method: "GET",
        url: "/queues/dlq",
      });
      expect(res.statusCode).toBe(403);
    }
    expect(dlqService.listDlqJobs).not.toHaveBeenCalled();
  });

  it("allows Owner to list recent DLQ alerts for the active tenant", async () => {
    currentRole = Role.Owner;
    vi.mocked(dlqService.listDlqAlerts).mockResolvedValueOnce([
      {
        id: "notifications:j1:123",
        queueName: "notifications",
        jobId: "j1",
        jobName: "send-email",
        tenantId: currentTenantId,
        attemptsMade: 3,
        maxAttempts: 3,
        failedReason: "SMTP error",
        timestamp: new Date().toISOString(),
      },
    ]);

    const res = await app.inject({
      method: "GET",
      url: "/queues/dlq/alerts",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.alerts).toHaveLength(1);
    expect(dlqService.listDlqAlerts).toHaveBeenCalledWith({
      tenantId: currentTenantId,
      queueName: undefined,
      limit: 50,
    });
  });

  it("returns 404 when replaying a cross-tenant or missing job", async () => {
    vi.mocked(dlqService.replayFailedJob).mockResolvedValueOnce({
      status: "not_found",
      queueName: "reports",
      jobId: "foreign-job",
    });

    const res = await app.inject({
      method: "POST",
      url: "/queues/dlq/reports/jobs/foreign-job/retry",
    });

    expect(res.statusCode).toBe(404);
    expect(dlqService.replayFailedJob).toHaveBeenCalledWith(
      "reports",
      "foreign-job",
      { tenantId: currentTenantId },
    );
  });

  it("returns 409 Conflict when replaying a job that is not in failed state", async () => {
    vi.mocked(dlqService.replayFailedJob).mockResolvedValueOnce({
      status: "not_failed",
      queueName: "reports",
      jobId: "active-job",
      currentState: "active",
    });

    const res = await app.inject({
      method: "POST",
      url: "/queues/dlq/reports/jobs/active-job/retry",
    });

    expect(res.statusCode).toBe(409);
  });

  it("replays single and bulk jobs and discards poison-pill jobs", async () => {
    vi.mocked(dlqService.replayFailedJob).mockResolvedValueOnce({
      status: "replayed",
      queueName: "notifications",
      jobId: "job-1",
    });

    const singleRes = await app.inject({
      method: "POST",
      url: "/queues/dlq/notifications/jobs/job-1/retry",
    });
    expect(singleRes.statusCode).toBe(200);

    vi.mocked(dlqService.replayFailedJobs).mockResolvedValueOnce({
      queueName: "notifications",
      replayedCount: 2,
      replayedIds: ["j1", "j2"],
      skippedCount: 0,
      errors: [],
    });

    const bulkRes = await app.inject({
      method: "POST",
      url: "/queues/dlq/notifications/retry",
      payload: { limit: 10, exhaustedOnly: true },
    });
    expect(bulkRes.statusCode).toBe(200);
    expect(bulkRes.json().data.replayedCount).toBe(2);

    vi.mocked(dlqService.discardFailedJob).mockResolvedValueOnce({
      status: "discarded",
      queueName: "notifications",
      jobId: "job-poison",
    });

    const delRes = await app.inject({
      method: "DELETE",
      url: "/queues/dlq/notifications/jobs/job-poison",
    });
    expect(delRes.statusCode).toBe(200);
  });

  it("rejects unknown queue names via Zod validation", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/queues/dlq/invalid-queue/jobs/job-1/retry",
    });
    expect(res.statusCode).toBe(400);
  });
});
