import { describe, it, expect, vi, beforeEach } from "vitest";
import { deleteProject } from "@/modules/projects/services/project.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => {
  const cascadeMock = () => ({
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
  });
  const mockTx = {
    project: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    budgetItem: cascadeMock(),
    budgetTransfer: cascadeMock(),
    expense: cascadeMock(),
    task: cascadeMock(),
    changeOrder: cascadeMock(),
    paymentApplication: cascadeMock(),
    retainageRecord: cascadeMock(),
    rFI: cascadeMock(),
    dailyReport: cascadeMock(),
    permit: cascadeMock(),
    document: cascadeMock(),
    photo: cascadeMock(),
    inspection: cascadeMock(),
    punchListItem: cascadeMock(),
    safetyIncident: cascadeMock(),
    submittal: cascadeMock(),
    purchaseOrder: cascadeMock(),
    vendorInvoice: cascadeMock(),
    receivingDiscrepancy: cascadeMock(),
    projectUpdate: cascadeMock(),
    projectContact: cascadeMock(),
    weatherDelay: cascadeMock(),
    projectMember: cascadeMock(),
    meetingMinutes: cascadeMock(),
    scheduleBaseline: cascadeMock(),
    fipChecklist: cascadeMock(),
    utilityLocate: cascadeMock(),
    siteLogisticsPlan: cascadeMock(),
    concretePour: cascadeMock(),
    bimModel: cascadeMock(),
    timecard: cascadeMock(),
    shiftAssignment: cascadeMock(),
    perDiemRecord: cascadeMock(),
    lienWaiver: cascadeMock(),
    ownerWeeklyReport: cascadeMock(),
    toolBoxTalk: cascadeMock(),
  };

  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
        updateMany: vi.fn(),
      },
      paymentApplication: {
        count: vi.fn(),
      },
      retainageRecord: {
        count: vi.fn(),
      },
      changeOrder: {
        count: vi.fn(),
      },
      purchaseOrder: {
        count: vi.fn(),
      },
      $transaction: vi
        .fn()
        .mockImplementation(
          async (callback: (tx: typeof mockTx) => Promise<unknown>) => {
            return callback(mockTx);
          },
        ),
    },
  };
});

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    del: vi.fn(),
    invalidateByTenantAndPattern: vi.fn(),
    generateListCacheKey: vi.fn(),
    get: vi.fn(),
    set: vi.fn(),
  },
}));

describe("Project Deletion Safeguards and Soft Delete (Task C-4 + H-3)", () => {
  const tenantId = "tenant-uuid-1";
  const projectId = "project-uuid-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns NOT_FOUND when project does not exist or is already deleted", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

    const result = await deleteProject(projectId, tenantId);

    expect(result).toEqual({ error: "NOT_FOUND" });
    expect(prisma.paymentApplication.count).not.toHaveBeenCalled();
  });

  it("blocks deletion when project has approved payment applications", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      tenantId,
      name: "Commercial Tower",
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.paymentApplication.count).mockResolvedValue(2);
    vi.mocked(prisma.retainageRecord.count).mockResolvedValue(0);
    vi.mocked(prisma.changeOrder.count).mockResolvedValue(0);
    vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0);

    const result = await deleteProject(projectId, tenantId);

    expect(result.error).toBe("ACTIVE_FINANCIAL_OBLIGATIONS");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("blocks deletion when project has active retainage balance held", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      tenantId,
      name: "Commercial Tower",
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.paymentApplication.count).mockResolvedValue(0);
    vi.mocked(prisma.retainageRecord.count).mockResolvedValue(1);
    vi.mocked(prisma.changeOrder.count).mockResolvedValue(0);
    vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0);

    const result = await deleteProject(projectId, tenantId);

    expect(result.error).toBe("ACTIVE_FINANCIAL_OBLIGATIONS");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("blocks deletion when project has approved change orders", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      tenantId,
      name: "Commercial Tower",
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.paymentApplication.count).mockResolvedValue(0);
    vi.mocked(prisma.retainageRecord.count).mockResolvedValue(0);
    vi.mocked(prisma.changeOrder.count).mockResolvedValue(1);
    vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0);

    const result = await deleteProject(projectId, tenantId);

    expect(result.error).toBe("ACTIVE_FINANCIAL_OBLIGATIONS");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("blocks deletion when project has open purchase orders", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      tenantId,
      name: "Commercial Tower",
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.paymentApplication.count).mockResolvedValue(0);
    vi.mocked(prisma.retainageRecord.count).mockResolvedValue(0);
    vi.mocked(prisma.changeOrder.count).mockResolvedValue(0);
    vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(1);

    const result = await deleteProject(projectId, tenantId);

    expect(result.error).toBe("ACTIVE_FINANCIAL_OBLIGATIONS");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("soft-deletes project and child entities when safe, and invalidates cache", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      tenantId,
      name: "Commercial Tower",
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.paymentApplication.count).mockResolvedValue(0);
    vi.mocked(prisma.retainageRecord.count).mockResolvedValue(0);
    vi.mocked(prisma.changeOrder.count).mockResolvedValue(0);
    vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0);

    const result = await deleteProject(projectId, tenantId);

    expect(result).toEqual({ data: true });
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(cacheService.del).toHaveBeenCalledWith(
      `project:${tenantId}:${projectId}`,
    );
    expect(cacheService.del).toHaveBeenCalledWith(
      `tenant:${tenantId}:project:${projectId}`,
    );
    expect(cacheService.del).toHaveBeenCalledWith(
      `tenant:${tenantId}:project:${projectId}:dashboard`,
    );
    expect(cacheService.del).toHaveBeenCalledWith(
      `tenant:${tenantId}:project:${projectId}:health`,
    );
    expect(cacheService.invalidateByTenantAndPattern).toHaveBeenCalledWith(
      tenantId,
      `projects:${tenantId}:*`,
    );
  });
});
