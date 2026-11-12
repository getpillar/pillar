import { describe, it, expect, vi, beforeEach } from "vitest";
import { getProjectHealth } from "@/modules/projects/services/project-health.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    task: {
      count: vi.fn(),
    },
    budgetItem: {
      aggregate: vi.fn(),
    },
    rFI: {
      count: vi.fn(),
    },
    safetyIncident: {
      count: vi.fn(),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("Project Health Service", () => {
  const tenantId = "tenant-health-1";
  const projectId = "proj-health-1";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cacheService.get).mockResolvedValue(null);
  });

  it("returns cached health result when present", async () => {
    const cachedHealth = {
      score: 92,
      status: "healthy",
      metrics: {
        tasks: { active: 3, overdue: 0 },
        budget: { total: 100000, spent: 40000 },
        rfis: { open: 1, overdue: 0, criticalOverdue: 0 },
        safety: {
          openIncidents: 0,
          highCriticalIncidents: 0,
          oshaRecordable: 0,
        },
      },
    };
    vi.mocked(cacheService.get).mockResolvedValue(cachedHealth);

    const result = await getProjectHealth(projectId, tenantId);

    expect(cacheService.get).toHaveBeenCalledWith(
      `tenant:${tenantId}:project:${projectId}:health`,
    );
    expect(result).toEqual(cachedHealth);
    expect(prisma.project.findFirst).not.toHaveBeenCalled();
  });

  it("returns null when project is missing or soft-deleted", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

    const result = await getProjectHealth(projectId, tenantId);

    expect(prisma.project.findFirst).toHaveBeenCalledWith({
      where: { id: projectId, tenantId, deletedAt: null },
      select: { id: true },
    });
    expect(result).toBeNull();
    expect(prisma.task.count).not.toHaveBeenCalled();
  });

  it("enforces deletedAt: null across all metric queries and caches computed health", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.task.count)
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(1);
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: { estimatedCost: 100000, actualCost: 50000 },
    } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.aggregate>>);
    vi.mocked(prisma.rFI.count)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    vi.mocked(prisma.safetyIncident.count)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);

    const result = await getProjectHealth(projectId, tenantId);

    expect(result).not.toBeNull();
    expect(result?.metrics).toEqual({
      tasks: { active: 8, overdue: 1 },
      budget: { total: 100000, spent: 50000 },
      rfis: { open: 4, overdue: 1, criticalOverdue: 0 },
      safety: {
        openIncidents: 1,
        highCriticalIncidents: 0,
        oshaRecordable: 0,
      },
    });

    for (const call of vi.mocked(prisma.task.count).mock.calls) {
      expect(call[0]?.where).toMatchObject({
        projectId,
        tenantId,
        deletedAt: null,
      });
    }
    expect(prisma.budgetItem.aggregate).toHaveBeenCalledWith({
      where: { projectId, tenantId, deletedAt: null },
      _sum: { estimatedCost: true, actualCost: true },
    });
    for (const call of vi.mocked(prisma.rFI.count).mock.calls) {
      expect(call[0]?.where).toMatchObject({
        projectId,
        tenantId,
        deletedAt: null,
      });
    }
    for (const call of vi.mocked(prisma.safetyIncident.count).mock.calls) {
      expect(call[0]?.where).toMatchObject({
        projectId,
        tenantId,
        deletedAt: null,
      });
    }

    expect(cacheService.set).toHaveBeenCalledWith(
      `tenant:${tenantId}:project:${projectId}:health`,
      result,
      60,
    );
  });
});
