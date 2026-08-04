import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";

interface ProjectContextCacheEntry {
  data: {
    name: string;
    status: string;
    startDate: string | null;
    estimatedEnd: string | null;
    totalBudget: number;
    currency: string;
    activeTasksCount: number;
    delayedTasksCount: number;
    openRfisCount: number;
    pendingPOsCount: number;
  };
  expiresAt: number;
}

const contextCache = new Map<string, ProjectContextCacheEntry>();
const CACHE_TTL_MS = 30_000; // 30s TTL cache for project context queries
const MAX_CACHE_ENTRIES = 500; // Maximum cache size to prevent memory leaks

function cleanupContextCache(now: number) {
  // Evict expired entries if cache is growing
  if (contextCache.size > MAX_CACHE_ENTRIES / 2) {
    for (const [key, entry] of contextCache.entries()) {
      if (entry.expiresAt <= now) {
        contextCache.delete(key);
      }
    }
  }
  // Hard capacity limit: evict oldest entry if still at max capacity
  if (contextCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = contextCache.keys().next().value;
    if (oldestKey) {
      contextCache.delete(oldestKey);
    }
  }
}

export const getProjectContextTool = createTool({
  id: "get-project-context",
  description:
    "Fetch full project context including metadata, status, budget summary, task metrics, open RFIs, and PO count",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
  }),
  outputSchema: z.object({
    name: z.string(),
    status: z.string(),
    startDate: z.string().nullable(),
    estimatedEnd: z.string().nullable(),
    totalBudget: z.number(),
    currency: z.string(),
    activeTasksCount: z.number(),
    delayedTasksCount: z.number(),
    openRfisCount: z.number(),
    pendingPOsCount: z.number(),
  }),
  execute: async ({ tenantId, projectId }) => {
    const cacheKey = `${tenantId}:${projectId}`;
    const now = Date.now();
    const cached = contextCache.get(cacheKey);

    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    const project = await prisma.project.findFirstOrThrow({
      where: { id: projectId, tenantId },
      select: {
        name: true,
        status: true,
        startDate: true,
        estimatedEnd: true,
        budget: true,
        currency: true,
      },
    });

    const [
      activeTasksCount,
      delayedTasksCount,
      openRfisCount,
      pendingPOsCount,
    ] = await Promise.all([
      prisma.task.count({
        where: {
          projectId,
          tenantId,
          status: { in: ["pending", "in_progress"] },
          deletedAt: null,
        },
      }),
      prisma.task.count({
        where: {
          projectId,
          tenantId,
          status: { in: ["delayed", "blocked"] },
          deletedAt: null,
        },
      }),
      prisma.rFI.count({
        where: {
          projectId,
          tenantId,
          status: { notIn: ["closed", "void", "answered"] },
          deletedAt: null,
        },
      }),
      prisma.purchaseOrder.count({
        where: {
          projectId,
          tenantId,
          status: { notIn: ["delivered", "closed", "void"] },
          deletedAt: null,
        },
      }),
    ]);

    const result = {
      name: project.name,
      status: project.status,
      startDate: project.startDate ? project.startDate.toISOString() : null,
      estimatedEnd: project.estimatedEnd
        ? project.estimatedEnd.toISOString()
        : null,
      totalBudget: Number(project.budget || 0),
      currency: project.currency || "USD",
      activeTasksCount,
      delayedTasksCount,
      openRfisCount,
      pendingPOsCount,
    };

    cleanupContextCache(now);

    contextCache.set(cacheKey, {
      data: result,
      expiresAt: now + CACHE_TTL_MS,
    });

    return result;
  },
});
