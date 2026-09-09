import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockPrisma, redisStore } = vi.hoisted(() => {
  const store = new Map<string, Map<string, string>>();
  const mockDb = {
    projectMemory: {
      upsert: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  return { mockPrisma: mockDb, redisStore: store };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
}));

vi.mock("../common/redis.js", () => {
  return {
    redis: {
      hset: vi.fn(async (key: string, field: string, value: string) => {
        let fields = redisStore.get(key);
        if (!fields) {
          fields = new Map<string, string>();
          redisStore.set(key, fields);
        }
        fields.set(field, value);
        return 1;
      }),
      hgetall: vi.fn(async (key: string) => {
        const fields = redisStore.get(key);
        if (!fields) return {};
        const obj: Record<string, string> = {};
        for (const [f, v] of fields.entries()) {
          obj[f] = v;
        }
        return obj;
      }),
      hdel: vi.fn(async (key: string, field: string) => {
        const fields = redisStore.get(key);
        if (fields && fields.has(field)) {
          fields.delete(field);
          return 1;
        }
        return 0;
      }),
    },
  };
});

import { redis } from "../common/redis.js";
import {
  saveProjectMemory,
  getProjectMemories,
  deleteProjectMemory,
  formatProjectMemoryContext,
  clearProjectMemoryFallbackStore,
} from "../domain/project-memory.service.js";
import { manageProjectMemoryTool } from "../mastra/tools/manage-project-memory.tool.js";

describe("Project-Level AI Memory Unit Tests (Dual-Write & Persistence)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
    redisStore.clear();
    clearProjectMemoryFallbackStore();
  });

  it("should dual-write to PostgreSQL and Redis cache on save", async () => {
    mockPrisma.projectMemory.upsert.mockResolvedValue({
      id: "mem-1",
      tenantId,
      projectId,
      category: "directive",
      key: "Owner Special Instruction",
      value:
        "No heavy equipment operation before 8:00 AM due to noise ordinance",
      sourceSessionId: "session-123",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const memory = await saveProjectMemory({
      tenantId,
      projectId,
      category: "directive",
      key: "Owner Special Instruction",
      value:
        "No heavy equipment operation before 8:00 AM due to noise ordinance",
      sourceSessionId: "session-123",
    });

    expect(memory.id).toBeDefined();
    expect(memory.key).toBe("Owner Special Instruction");

    // 1. Verify PostgreSQL persistence
    expect(mockPrisma.projectMemory.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: memory.id },
        create: expect.objectContaining({
          tenantId,
          projectId,
          category: "directive",
          key: "Owner Special Instruction",
        }),
      }),
    );

    // 2. Verify Redis cache write
    const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
    expect(redis.hset).toHaveBeenCalledWith(
      redisKey,
      memory.id,
      expect.stringContaining("Owner Special Instruction"),
    );
  });

  it("should serve reads from Redis cache without querying PostgreSQL (Cache Hit)", async () => {
    // Pre-populate Redis
    const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
    const cachedItem = {
      id: "mem-cached",
      tenantId,
      projectId,
      category: "preference",
      key: "Preferred Subcontractor",
      value: "Use Miller Glass for curtain walls",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await redis.hset(redisKey, cachedItem.id, JSON.stringify(cachedItem));

    const memories = await getProjectMemories(tenantId, projectId);

    expect(memories.length).toBe(1);
    expect(memories[0]?.key).toBe("Preferred Subcontractor");
    // Database was NOT queried because Redis hit succeeded
    expect(mockPrisma.projectMemory.findMany).not.toHaveBeenCalled();
  });

  it("should hydrate from PostgreSQL and warm Redis cache on cache miss (Cold Start)", async () => {
    // Ensure Redis is empty
    const now = new Date();
    mockPrisma.projectMemory.findMany.mockResolvedValue([
      {
        id: "mem-db-1",
        tenantId,
        projectId,
        category: "decision",
        key: "LEED Certification Target",
        value: "Targeting LEED Gold certification with energy credits",
        sourceSessionId: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const memories = await getProjectMemories(tenantId, projectId);

    expect(memories.length).toBe(1);
    expect(memories[0]?.key).toBe("LEED Certification Target");

    // Verified PostgreSQL was queried with proper tenant scoping
    expect(mockPrisma.projectMemory.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        projectId,
      },
      orderBy: { updatedAt: "desc" },
    });

    // Verified Redis cache was hydrated
    const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
    expect(redis.hset).toHaveBeenCalledWith(
      redisKey,
      "mem-db-1",
      expect.stringContaining("LEED Certification Target"),
    );
  });

  it("should filter by category when querying memories", async () => {
    mockPrisma.projectMemory.findMany.mockResolvedValue([
      {
        id: "mem-risk-1",
        tenantId,
        projectId,
        category: "risk",
        key: "Geotechnical Risk",
        value: "High water table requires dewatering system",
        sourceSessionId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const memories = await getProjectMemories(tenantId, projectId, "risk");

    expect(memories.length).toBe(1);
    expect(memories[0]?.category).toBe("risk");
    expect(mockPrisma.projectMemory.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        projectId,
        category: "risk",
      },
      orderBy: { updatedAt: "desc" },
    });
  });

  it("should delete from both PostgreSQL and Redis cache", async () => {
    mockPrisma.projectMemory.deleteMany.mockResolvedValue({ count: 1 });
    const memoryId = "mem-to-delete";

    // Set item in Redis
    const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
    await redis.hset(
      redisKey,
      memoryId,
      JSON.stringify({ id: memoryId, key: "temp" }),
    );

    const deleted = await deleteProjectMemory(tenantId, projectId, memoryId);

    expect(deleted).toBe(true);
    expect(mockPrisma.projectMemory.deleteMany).toHaveBeenCalledWith({
      where: {
        id: memoryId,
        tenantId,
        projectId,
      },
    });
    expect(redis.hdel).toHaveBeenCalledWith(redisKey, memoryId);
  });

  it("should gracefully degrade to Redis and in-memory fallback if PostgreSQL write fails", async () => {
    mockPrisma.projectMemory.upsert.mockRejectedValue(
      new Error("PostgreSQL connection refused"),
    );

    const memory = await saveProjectMemory({
      tenantId,
      projectId,
      category: "directive",
      key: "Safety Directive",
      value: "100% tie-off mandatory above 6 feet",
    });

    expect(memory.id).toBeDefined();
    expect(memory.key).toBe("Safety Directive");

    // Memory was still cached in Redis
    const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
    expect(redis.hset).toHaveBeenCalledWith(
      redisKey,
      memory.id,
      expect.stringContaining("Safety Directive"),
    );

    // Can still retrieve it
    const memories = await getProjectMemories(tenantId, projectId);
    expect(memories.length).toBe(1);
    expect(memories[0]?.key).toBe("Safety Directive");
  });

  it("should format project memory context for prompt injection", async () => {
    const now = new Date();
    mockPrisma.projectMemory.findMany.mockResolvedValue([
      {
        id: "mem-dir-1",
        tenantId,
        projectId,
        category: "directive",
        key: "Site Access",
        value: "North gate only for concrete transit mixers",
        sourceSessionId: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const formatted = await formatProjectMemoryContext(tenantId, projectId);

    expect(formatted).toContain("=== Cross-Session Project Memory Context ===");
    expect(formatted).toContain("[DIRECTIVE] Site Access: North gate only");
    expect(formatted).toContain(
      "=============================================",
    );
  });

  it("should execute manageProjectMemoryTool save, get, and delete actions with persistence", async () => {
    mockPrisma.projectMemory.upsert.mockResolvedValue({} as never);
    mockPrisma.projectMemory.deleteMany.mockResolvedValue({ count: 1 });

    const executeFn = manageProjectMemoryTool.execute!;

    // 1. Tool: save action
    const saveRes = (await executeFn(
      {
        tenantId,
        projectId,
        action: "save",
        category: "decision",
        key: "Structural Approval",
        value: "PE approved Grade 60 steel substitution for east wing columns",
      },
      {} as never,
    )) as { success: boolean; memories: Array<{ id: string; key: string }> };

    expect(saveRes.success).toBe(true);
    expect(saveRes.memories[0]?.key).toBe("Structural Approval");
    const memId = saveRes.memories[0]!.id;

    // 2. Tool: get action
    const getRes = (await executeFn(
      {
        tenantId,
        projectId,
        action: "get",
        category: "decision",
      },
      {} as never,
    )) as { success: boolean; memories: Array<{ id: string; key: string }> };

    expect(getRes.success).toBe(true);
    expect(getRes.memories.some((m) => m.id === memId)).toBe(true);

    // 3. Tool: delete action
    const delRes = (await executeFn(
      {
        tenantId,
        projectId,
        action: "delete",
        memoryId: memId,
      },
      {} as never,
    )) as { success: boolean };

    expect(delRes.success).toBe(true);
    expect(mockPrisma.projectMemory.deleteMany).toHaveBeenCalledWith({
      where: {
        id: memId,
        tenantId,
        projectId,
      },
    });
  });
});
