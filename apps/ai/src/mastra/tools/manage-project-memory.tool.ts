import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import {
  saveProjectMemory,
  getProjectMemories,
  deleteProjectMemory,
  type MemoryCategory,
} from "../../domain/project-memory.service.js";
import { traceAsync } from "../../common/tracer.js";

const MemoryItemSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  category: z.enum(["decision", "directive", "risk", "preference", "general"]),
  key: z.string(),
  value: z.string(),
  sourceSessionId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const manageProjectMemoryTool = createTool({
  id: "manage-project-memory",
  description:
    "Manage project-level cross-session memory (save, get, delete directives, structural decisions, or operational preferences).",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    action: z.enum(["save", "get", "delete"]),
    category: z
      .enum(["decision", "directive", "risk", "preference", "general"])
      .optional(),

    key: z
      .string()
      .optional()
      .describe("Name or title of memory item when saving"),
    value: z
      .string()
      .optional()
      .describe("Detailed value or content of memory item when saving"),
    memoryId: z
      .string()
      .optional()
      .describe("Unique memoryId required when deleting a memory item"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    action: z.string(),
    message: z.string(),
    memories: z.array(MemoryItemSchema),
  }),
  execute: async ({
    tenantId,
    projectId,
    action,
    category,
    key,
    value,
    memoryId,
  }) => {
    return traceAsync(
      {
        name: "tool-manage-project-memory",
        attributes: {
          tenantId,
          projectId,
          action,
          category: category || "general",
        },
      },
      async (span) => {
        if (action === "save") {
          if (!key || !value) {
            throw new Error(
              "Both 'key' and 'value' are required when saving a project memory.",
            );
          }
          const saved = await saveProjectMemory({
            tenantId,
            projectId,
            category: category as MemoryCategory,
            key,
            value,
          });
          span.attributes.memoryId = saved.id;
          return {
            success: true,
            action: "save",
            message: `Successfully saved project memory '${key}' under category '${category}'.`,
            memories: [saved],
          };
        }

        if (action === "delete") {
          if (!memoryId) {
            throw new Error(
              "'memoryId' is required when deleting a project memory.",
            );
          }
          const deleted = await deleteProjectMemory(
            tenantId,
            projectId,
            memoryId,
          );
          return {
            success: deleted,
            action: "delete",
            message: deleted
              ? `Successfully deleted project memory '${memoryId}'.`
              : `Project memory '${memoryId}' not found.`,
            memories: [],
          };
        }

        const items = await getProjectMemories(
          tenantId,
          projectId,
          category as MemoryCategory,
        );
        return {
          success: true,
          action: "get",
          message: `Retrieved ${items.length} project memories.`,
          memories: items,
        };
      },
    );
  },
});
