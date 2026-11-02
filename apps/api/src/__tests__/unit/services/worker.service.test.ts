import { describe, it, expect, vi, beforeEach } from "vitest";
import { getWorkers } from "@/modules/labor/services/worker.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    worker: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

import { prisma } from "@pillar/database";

describe("Worker Service — getWorkers pagination (Point 1.2)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns paginated workers with default skip=0 and take=20", async () => {
    const mockWorkers = [
      { id: "worker-1", name: "Worker 1", isActive: true },
      { id: "worker-2", name: "Worker 2", isActive: true },
    ];
    vi.mocked(prisma.worker.findMany).mockResolvedValue(mockWorkers as never);
    vi.mocked(prisma.worker.count).mockResolvedValue(2);

    const result = await getWorkers(tenantId, {});

    expect(prisma.worker.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        isActive: true,
      },
      include: {
        skills: { where: { deletedAt: null } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip: 0,
      take: 20,
    });
    expect(prisma.worker.count).toHaveBeenCalledWith({
      where: {
        tenantId,
        isActive: true,
      },
    });
    expect(result.data).toEqual(mockWorkers);
    expect(result.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
  });

  it("applies trade and search filters with custom page and limit", async () => {
    vi.mocked(prisma.worker.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.worker.count).mockResolvedValue(55);

    const result = await getWorkers(tenantId, {
      page: 3,
      limit: 10,
      trade: "Electrical",
      search: "Carlos",
    });

    expect(prisma.worker.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        isActive: true,
        trade: "Electrical",
        OR: [
          { name: { contains: "Carlos", mode: "insensitive" } },
          { employeeId: { contains: "Carlos", mode: "insensitive" } },
          { role: { contains: "Carlos", mode: "insensitive" } },
        ],
      },
      include: {
        skills: { where: { deletedAt: null } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip: 20,
      take: 10,
    });
    expect(prisma.worker.count).toHaveBeenCalledWith({
      where: {
        tenantId,
        isActive: true,
        trade: "Electrical",
        OR: [
          { name: { contains: "Carlos", mode: "insensitive" } },
          { employeeId: { contains: "Carlos", mode: "insensitive" } },
          { role: { contains: "Carlos", mode: "insensitive" } },
        ],
      },
    });
    expect(result.pagination).toEqual({
      page: 3,
      limit: 10,
      total: 55,
      totalPages: 6,
    });
  });
});
