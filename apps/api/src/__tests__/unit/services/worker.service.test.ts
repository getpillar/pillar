import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getWorkers,
  getWorkerById,
  createWorker,
  updateWorker,
  createWorkerSkill,
  deleteWorkerSkill,
} from "@/modules/labor/services/worker.service.js";

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    prisma: {
      worker: {
        findMany: vi.fn(),
        count: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
      },
      workerSkill: {
        create: vi.fn(),
        updateMany: vi.fn(),
        deleteMany: vi.fn(),
      },
    },
  };
});

import { prisma, Prisma } from "@pillar/database";

describe("Worker Service — getWorkers pagination", () => {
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

  it("retrieves workers and formats stored Decimal hourlyRate into numbers", async () => {
    const mockWorkers = [
      {
        id: "worker-1",
        name: "Worker 1",
        hourlyRate: new Prisma.Decimal("72.50"),
        isActive: true,
      },
      {
        id: "worker-2",
        name: "Worker 2",
        hourlyRate: null,
        isActive: true,
      },
    ];
    vi.mocked(prisma.worker.findMany).mockResolvedValue(mockWorkers as never);
    vi.mocked(prisma.worker.count).mockResolvedValue(2);

    const result = await getWorkers(tenantId, {});

    expect(result.data).toEqual([
      {
        id: "worker-1",
        name: "Worker 1",
        hourlyRate: 72.5,
        isActive: true,
      },
      {
        id: "worker-2",
        name: "Worker 2",
        hourlyRate: undefined,
        isActive: true,
      },
    ]);
  });
});

describe("Worker Service — getWorkerById hourlyRate persistence", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const workerId = "worker-single-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns worker with formatted hourlyRate when stored in database", async () => {
    const mockWorker = {
      id: workerId,
      tenantId,
      name: "Sam Carpenter",
      role: "Lead Carpenter",
      hourlyRate: new Prisma.Decimal("85.75"),
      isActive: true,
      skills: [],
      shifts: [],
    };
    vi.mocked(prisma.worker.findFirst).mockResolvedValue(mockWorker as never);

    const result = await getWorkerById(workerId, tenantId);

    expect(result).toEqual({
      data: {
        ...mockWorker,
        hourlyRate: 85.75,
      },
    });
  });

  it("returns NOT_FOUND when worker does not exist", async () => {
    vi.mocked(prisma.worker.findFirst).mockResolvedValue(null);

    const result = await getWorkerById("non-existent", tenantId);
    expect(result).toEqual({ error: "NOT_FOUND" });
  });
});

describe("Worker Service — createWorker type safety & explicit mapping", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates worker with explicit fields mapped to prisma.worker.create and parses hourlyRate", async () => {
    const createdRecord = {
      id: "worker-new-1",
      tenantId,
      name: "Alice Smith",
      role: "Electrician",
      classification: "journeyman",
      trade: "Electrical",
      unionLocal: "Local 103",
      employeeId: "EMP-001",
      email: "alice@example.com",
      phone: "555-1234",
      userId: null,
      certifications: [],
      status: "active",
      maxHoursPerWeek: 40,
      overtimeAllowed: true,
      homeProjectId: null,
      notes: "First class",
      isActive: true,
    };
    vi.mocked(prisma.worker.create).mockResolvedValue(createdRecord as never);

    const result = await createWorker({
      tenantId,
      name: "Alice Smith",
      role: "Electrician",
      trade: "Electrical",
      unionLocal: "Local 103",
      employeeId: "EMP-001",
      email: "alice@example.com",
      phone: "555-1234",
      notes: "First class",
      hourlyRate: "65.50",
    });

    expect(prisma.worker.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        name: "Alice Smith",
        role: "Electrician",
        classification: "journeyman",
        trade: "Electrical",
        unionLocal: "Local 103",
        employeeId: "EMP-001",
        email: "alice@example.com",
        phone: "555-1234",
        userId: null,
        hourlyRate: new Prisma.Decimal("65.50"),
        certifications: [],
        status: "active",
        maxHoursPerWeek: 40,
        overtimeAllowed: true,
        homeProjectId: null,
        notes: "First class",
      },
    });

    expect(result.data).toEqual({
      ...createdRecord,
      hourlyRate: 65.5,
    });
  });

  it("converts empty string email to null and sets default values", async () => {
    const createdRecord = {
      id: "worker-new-2",
      tenantId,
      name: "Bob Jones",
      role: "Carpenter",
      classification: "apprentice",
      trade: null,
      unionLocal: null,
      employeeId: null,
      email: null,
      phone: null,
      userId: null,
      certifications: [],
      status: "active",
      maxHoursPerWeek: 35,
      overtimeAllowed: false,
      homeProjectId: null,
      notes: null,
      isActive: true,
    };
    vi.mocked(prisma.worker.create).mockResolvedValue(createdRecord as never);

    const result = await createWorker({
      tenantId,
      name: "Bob Jones",
      role: "Carpenter",
      classification: "apprentice",
      email: "",
      maxHoursPerWeek: 35,
      overtimeAllowed: false,
    });

    expect(prisma.worker.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        name: "Bob Jones",
        role: "Carpenter",
        classification: "apprentice",
        trade: null,
        unionLocal: null,
        employeeId: null,
        email: null,
        phone: null,
        userId: null,
        hourlyRate: null,
        certifications: [],
        status: "active",
        maxHoursPerWeek: 35,
        overtimeAllowed: false,
        homeProjectId: null,
        notes: null,
      },
    });

    expect(result.data.hourlyRate).toBeUndefined();
  });
});

describe("Worker Service — updateWorker type safety", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const workerId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates worker with explicit mapped fields and scoped tenantId + isActive", async () => {
    vi.mocked(prisma.worker.updateMany).mockResolvedValue({ count: 1 });
    const updatedWorker = {
      id: workerId,
      tenantId,
      name: "Alice Updated",
      role: "Lead Electrician",
      classification: "foreman",
      skills: [],
    };
    vi.mocked(prisma.worker.findFirst).mockResolvedValue(
      updatedWorker as never,
    );

    const result = await updateWorker(workerId, tenantId, {
      name: "Alice Updated",
      role: "Lead Electrician",
      classification: "foreman",
      hourlyRate: 75,
    });

    expect(prisma.worker.updateMany).toHaveBeenCalledWith({
      where: {
        id: workerId,
        tenantId,
        isActive: true,
      },
      data: {
        name: "Alice Updated",
        role: "Lead Electrician",
        classification: "foreman",
        hourlyRate: new Prisma.Decimal(75),
      },
    });

    expect(prisma.worker.findFirst).toHaveBeenCalledWith({
      where: { id: workerId, tenantId },
      include: { skills: { where: { deletedAt: null } } },
    });

    expect(result).toEqual({
      data: {
        ...updatedWorker,
        hourlyRate: 75,
      },
    });
  });

  it("returns error NOT_FOUND when worker does not exist or belongs to another tenant", async () => {
    vi.mocked(prisma.worker.updateMany).mockResolvedValue({ count: 0 });

    const result = await updateWorker(workerId, tenantId, {
      name: "Unknown Worker",
    });

    expect(prisma.worker.updateMany).toHaveBeenCalledWith({
      where: {
        id: workerId,
        tenantId,
        isActive: true,
      },
      data: {
        name: "Unknown Worker",
      },
    });
    expect(prisma.worker.findFirst).not.toHaveBeenCalled();
    expect(result).toEqual({ error: "NOT_FOUND" });
  });
});

describe("Worker Service — worker skill isActive checks (Point 1.6)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const workerId = "22222222-2222-2222-2222-222222222222";
  const skillId = "33333333-3333-3333-3333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("checks isActive: true in createWorkerSkill worker lookup", async () => {
    vi.mocked(prisma.worker.findFirst).mockResolvedValue({
      id: workerId,
      tenantId,
      isActive: true,
    } as never);
    const mockSkill = {
      id: skillId,
      workerId,
      skillName: "Welding",
      proficiency: "expert",
      certRequired: true,
    };
    vi.mocked(prisma.workerSkill.create).mockResolvedValue(mockSkill as never);

    const result = await createWorkerSkill(workerId, tenantId, {
      skillName: "Welding",
      proficiency: "expert",
      certRequired: true,
    });

    expect(prisma.worker.findFirst).toHaveBeenCalledWith({
      where: {
        id: workerId,
        tenantId,
        isActive: true,
      },
    });
    expect(prisma.workerSkill.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        workerId,
        skillName: "Welding",
        proficiency: "expert",
        certRequired: true,
      },
    });
    expect(result).toEqual({ data: mockSkill });
  });

  it("rejects createWorkerSkill with NOT_FOUND if worker is soft-deleted or inactive", async () => {
    vi.mocked(prisma.worker.findFirst).mockResolvedValue(null);

    const result = await createWorkerSkill(workerId, tenantId, {
      skillName: "Carpentry",
    });

    expect(prisma.worker.findFirst).toHaveBeenCalledWith({
      where: {
        id: workerId,
        tenantId,
        isActive: true,
      },
    });
    expect(prisma.workerSkill.create).not.toHaveBeenCalled();
    expect(result).toEqual({ error: "NOT_FOUND" });
  });

  it("checks isActive: true and soft-deletes via updateMany with deletedAt (Point 1.6 & 1.7)", async () => {
    vi.mocked(prisma.worker.findFirst).mockResolvedValue({
      id: workerId,
      tenantId,
      isActive: true,
    } as never);
    vi.mocked(prisma.workerSkill.updateMany).mockResolvedValue({ count: 1 });

    const result = await deleteWorkerSkill(workerId, skillId, tenantId);

    expect(prisma.worker.findFirst).toHaveBeenCalledWith({
      where: {
        id: workerId,
        tenantId,
        isActive: true,
      },
    });
    expect(prisma.workerSkill.updateMany).toHaveBeenCalledWith({
      where: {
        id: skillId,
        workerId,
        tenantId,
        deletedAt: null,
      },
      data: {
        deletedAt: expect.any(Date),
      },
    });
    expect(result).toEqual({ data: true });
  });

  it("returns NOT_FOUND if skill does not exist or was already soft-deleted (Point 1.7)", async () => {
    vi.mocked(prisma.worker.findFirst).mockResolvedValue({
      id: workerId,
      tenantId,
      isActive: true,
    } as never);
    vi.mocked(prisma.workerSkill.updateMany).mockResolvedValue({ count: 0 });

    const result = await deleteWorkerSkill(workerId, skillId, tenantId);

    expect(prisma.workerSkill.updateMany).toHaveBeenCalledWith({
      where: {
        id: skillId,
        workerId,
        tenantId,
        deletedAt: null,
      },
      data: {
        deletedAt: expect.any(Date),
      },
    });
    expect(result).toEqual({ error: "NOT_FOUND" });
  });

  it("rejects deleteWorkerSkill with NOT_FOUND if worker is soft-deleted or inactive (Point 1.6)", async () => {
    vi.mocked(prisma.worker.findFirst).mockResolvedValue(null);

    const result = await deleteWorkerSkill(workerId, skillId, tenantId);

    expect(prisma.worker.findFirst).toHaveBeenCalledWith({
      where: {
        id: workerId,
        tenantId,
        isActive: true,
      },
    });
    expect(prisma.workerSkill.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ error: "NOT_FOUND" });
  });
});
