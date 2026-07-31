import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";

export const getActiveRfisTool = createTool({
  id: "get-active-rfis",
  description:
    "Fetch active or overdue Requests for Information (RFIs) for a project",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
  }),
  outputSchema: z.object({
    totalActiveRfis: z.number(),
    rfis: z.array(
      z.object({
        id: z.string(),
        rfiNumber: z.string(),
        subject: z.string(),
        status: z.string(),
        priority: z.string(),
        dueDate: z.string().nullable(),
      }),
    ),
  }),
  execute: async ({ tenantId, projectId }) => {
    const rfis = await prisma.rFI.findMany({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { notIn: ["closed", "void", "answered"] },
      },
      select: {
        id: true,
        rfiNumber: true,
        subject: true,
        status: true,
        priority: true,
        dateRequired: true,
      },
      take: 10,
    });

    return {
      totalActiveRfis: rfis.length,
      rfis: rfis.map((r) => ({
        id: r.id,
        rfiNumber: r.rfiNumber,
        subject: r.subject,
        status: r.status,
        priority: r.priority,
        dueDate: r.dateRequired ? r.dateRequired.toISOString() : null,
      })),
    };
  },
});
