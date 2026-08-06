import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      task: {
        create: vi.fn(),
      },
    },
  };
});

vi.mock("../domain/embedding.service.js", () => {
  return {
    searchDocumentVectors: vi.fn(),
  };
});

import { prisma } from "@pillar/database";
import { searchDocumentVectors } from "../domain/embedding.service.js";
import { extractSubmittalLogTasksTool } from "../mastra/tools/extract-submittal-log-tasks.tool.js";

describe("Submittal Log Extraction Tool Unit Tests (Phase 4 Task 4)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should parse submittal chunks and create schedule tasks in database", async () => {
    vi.mocked(searchDocumentVectors).mockResolvedValue([
      {
        documentId: "doc-1",
        documentName: "Spec 03 30 00 Cast-in-Place Concrete",
        documentType: "submittal",
        chunkIndex: 0,
        content:
          "SECTION 03 30 00: Submit product data for all concrete mix designs and admixtures 21 days prior to placement.",
        score: 0.92,
      },
      {
        documentId: "doc-2",
        documentName: "Spec 05 12 00 Structural Steel",
        documentType: "submittal",
        chunkIndex: 0,
        content:
          "SECTION 05 12 00: Provide detailed shop drawings for all steel column connections and base plates.",
        score: 0.88,
      },
    ]);

    vi.mocked(prisma.task.create).mockImplementation((async (args: any) => {
      return {
        id: `created-task-${Math.random().toString(36).substring(7)}`,
        ...(args?.data as Record<string, unknown>),
      };
    }) as any);

    const executeFn = extractSubmittalLogTasksTool.execute!;
    const result = (await executeFn(
      { tenantId, projectId, createTasks: true },
      {} as never,
    )) as {
      submittalsExtracted: Array<{
        submittalTitle: string;
        submittalType: string;
      }>;
      tasksCreatedCount: number;
      createdTaskIds: string[];
      summary: string;
    };

    expect(result.submittalsExtracted).toHaveLength(2);
    expect(result.tasksCreatedCount).toBe(2);
    expect(result.createdTaskIds).toHaveLength(2);
    expect(result.summary).toContain(
      "Extracted 2 submittal requirements and created 2 pending schedule tasks",
    );
    expect(prisma.task.create).toHaveBeenCalledTimes(2);
  });

  it("should support dry-run extraction without creating tasks", async () => {
    vi.mocked(searchDocumentVectors).mockResolvedValue([]);

    const executeFn = extractSubmittalLogTasksTool.execute!;

    const result = (await executeFn(
      { tenantId, projectId, createTasks: false },
      {} as never,
    )) as {
      submittalsExtracted: Array<{ submittalTitle: string }>;
      tasksCreatedCount: number;
      summary: string;
    };

    expect(result.submittalsExtracted.length).toBeGreaterThan(0);
    expect(result.tasksCreatedCount).toBe(0);
    expect(result.summary).toContain("preview mode, no tasks created");
    expect(prisma.task.create).not.toHaveBeenCalled();
  });
});
