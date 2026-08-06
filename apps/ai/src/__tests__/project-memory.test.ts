import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("../common/redis.js", () => {
  const store = new Map<string, Map<string, string>>();
  return {
    redis: {
      hset: vi.fn(async (key: string, field: string, value: string) => {
        let fields = store.get(key);
        if (!fields) {
          fields = new Map<string, string>();
          store.set(key, fields);
        }
        fields.set(field, value);
        return 1;
      }),
      hgetall: vi.fn(async (key: string) => {
        const fields = store.get(key);
        if (!fields) return {};
        const obj: Record<string, string> = {};
        for (const [f, v] of fields.entries()) {
          obj[f] = v;
        }
        return obj;
      }),
      hdel: vi.fn(async (key: string, field: string) => {
        const fields = store.get(key);
        if (fields && fields.has(field)) {
          fields.delete(field);
          return 1;
        }
        return 0;
      }),
    },
  };
});

import {
  saveProjectMemory,
  getProjectMemories,
  deleteProjectMemory,
  formatProjectMemoryContext,
} from "../domain/project-memory.service.js";
import { manageProjectMemoryTool } from "../mastra/tools/manage-project-memory.tool.js";

describe("Project-Level AI Memory Unit Tests (Phase 4 Task 1)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should save, retrieve, and delete project memories across sessions", async () => {
    const memory = await saveProjectMemory({
      tenantId,
      projectId,
      category: "directive",
      key: "Owner Special Instruction",
      value:
        "No heavy equipment operation before 8:00 AM due to noise ordinance",
    });

    expect(memory.id).toBeDefined();
    expect(memory.key).toBe("Owner Special Instruction");

    const memories = await getProjectMemories(tenantId, projectId);
    expect(memories.length).toBeGreaterThanOrEqual(1);
    expect(memories[0]?.key).toBe("Owner Special Instruction");

    const formatted = await formatProjectMemoryContext(tenantId, projectId);
    expect(formatted).toContain("=== Cross-Session Project Memory Context ===");
    expect(formatted).toContain("No heavy equipment operation before 8:00 AM");

    const deleted = await deleteProjectMemory(tenantId, projectId, memory.id);
    expect(deleted).toBe(true);
  });

  it("should execute manageProjectMemoryTool save, get, and delete actions", async () => {
    const executeFn = manageProjectMemoryTool.execute!;

    // Save action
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

    // Get action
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

    // Delete action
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
  });
});
