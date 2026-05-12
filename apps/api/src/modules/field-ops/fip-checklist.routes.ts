import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  CreateFipChecklistSchema,
  UpdateFipChecklistSchema,
  UpdateFipChecklistItemSchema,
} from "@buildtrack/shared";

const getFipChecklistsQuerySchema = z.object({
  status: z.string().optional(),
  trade: z.string().optional(),
});

export const fipChecklistRoutes: FastifyPluginAsync = async (fastify) => {
  // List FIP checklists for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const queryResult = getFipChecklistsQuerySchema.safeParse(request.query);

    if (!queryResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query parameters",
          details: queryResult.error.errors,
        },
      });
    }

    const { status, trade } = queryResult.data;

    const checklists = await fastify.prisma.fipChecklist.findMany({
      where: {
        projectId,
        tenantId: (request.user as { tenantId: string }).tenantId,
        ...(status && { status }),
        ...(trade && { trade }),
      },
      include: {
        creator: { select: { name: true } },
        inspector: { select: { name: true } },
        _count: {
          select: { items: true },
        },
        items: {
          select: { result: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Compute pass/fail item counts for UI summary
    const formattedChecklists = checklists.map((c) => {
      const passedItems = c.items.filter(
        (i) => i.result === "pass" || i.result === "na"
      ).length;
      const failedItems = c.items.filter((i) => i.result === "fail").length;
      const pendingItems = c.items.filter((i) => i.result === "pending").length;

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { items, ...rest } = c;
      return {
        ...rest,
        stats: {
          total: c._count.items,
          passed: passedItems,
          failed: failedItems,
          pending: pendingItems,
        },
      };
    });

    return reply.send({ success: true, data: formattedChecklists });
  });

  // Get summary for project
  fastify.get("/projects/:projectId/summary", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };

    const checklists = await fastify.prisma.fipChecklist.findMany({
      where: {
        projectId,
        tenantId: (request.user as { tenantId: string }).tenantId,
      },
      select: {
        status: true,
      },
    });

    const summary = {
      total: checklists.length,
      passed: checklists.filter((c) => c.status === "passed").length,
      failed: checklists.filter((c) => c.status === "failed").length,
      inProgress: checklists.filter((c) => c.status === "in_progress").length,
      needsCorrection: checklists.filter((c) => c.status === "needs_correction").length,
      draft: checklists.filter((c) => c.status === "draft").length,
    };

    return reply.send({ success: true, data: summary });
  });

  // Get single FIP checklist with items
  fastify.get("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };

    const checklist = await fastify.prisma.fipChecklist.findFirst({
      where: {
        id,
        tenantId: (request.user as { tenantId: string }).tenantId,
      },
      include: {
        creator: { select: { name: true } },
        inspector: { select: { name: true } },
        items: {
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    if (!checklist) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
      });
    }

    return reply.send({ success: true, data: checklist });
  });

  // Create FIP checklist
  fastify.post("/", async (request, reply) => {
    try {
      const body = CreateFipChecklistSchema.parse(request.body);

      // Auto-generate checklist number
      const count = await fastify.prisma.fipChecklist.count({
        where: {
          projectId: body.projectId,
          tenantId: (request.user as { tenantId: string }).tenantId,
        },
      });
      const checklistNumber = `FIP-${String(count + 1).padStart(3, "0")}`;

      // Create checklist and items in a transaction
      const checklist = await fastify.prisma.$transaction(async (tx) => {
        const created = await tx.fipChecklist.create({
          data: {
            tenantId: (request.user as { tenantId: string }).tenantId,
            projectId: body.projectId,
            checklistNumber,
            title: body.title,
            trade: body.trade,
            location: body.location,
            drawingRef: body.drawingRef,
            specSection: body.specSection,
            notes: body.notes,
            createdBy: (request.user as { id: string }).id,
            items: {
              create: body.items.map((item, index) => ({
                title: item.title,
                description: item.description,
                sortOrder: index,
                result: "pending",
              })),
            },
          },
          include: {
            items: true,
          },
        });
        return created;
      });

      return reply.status(201).send({ success: true, data: checklist });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: error.errors,
          },
        });
      }
      throw error;
    }
  });

  // Update FIP checklist
  fastify.patch("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = UpdateFipChecklistSchema.parse(request.body);

      const result = await fastify.prisma.fipChecklist.updateMany({
        where: {
          id,
          tenantId: (request.user as { tenantId: string }).tenantId,
        },
        data: body,
      });

      if (result.count === 0) {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
        });
      }

      const updated = await fastify.prisma.fipChecklist.findFirst({
        where: { id },
      });

      return reply.send({ success: true, data: updated });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: error.errors,
          },
        });
      }
      throw error;
    }
  });

  // Update checklist item result
  fastify.patch("/:id/items/:itemId", async (request, reply) => {
    const { id, itemId } = request.params as { id: string; itemId: string };

    try {
      const body = UpdateFipChecklistItemSchema.parse(request.body);

      // Verify the checklist belongs to the tenant
      const checklist = await fastify.prisma.fipChecklist.findFirst({
        where: {
          id,
          tenantId: (request.user as { tenantId: string }).tenantId,
        },
      });

      if (!checklist) {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
        });
      }

      // If this is the first item being updated, transition checklist from draft to in_progress
      if (checklist.status === "draft") {
        await fastify.prisma.fipChecklist.update({
          where: { id },
          data: { status: "in_progress" },
        });
      }

      const result = await fastify.prisma.fipChecklistItem.updateMany({
        where: {
          id: itemId,
          checklistId: id,
        },
        data: {
          ...body,
          // nullish notes will be set to null
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        },
      });

      if (result.count === 0) {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "FIP Checklist Item not found" },
        });
      }

      const updatedItem = await fastify.prisma.fipChecklistItem.findFirst({
        where: { id: itemId },
      });

      return reply.send({ success: true, data: updatedItem });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: error.errors,
          },
        });
      }
      throw error;
    }
  });

  // Complete checklist
  fastify.post("/:id/complete", async (request, reply) => {
    const { id } = request.params as { id: string };

    const checklist = await fastify.prisma.fipChecklist.findFirst({
      where: {
        id,
        tenantId: (request.user as { tenantId: string }).tenantId,
      },
      include: {
        items: true,
      },
    });

    if (!checklist) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
      });
    }

    // Check if all items have a result
    const hasPendingItems = checklist.items.some((item) => item.result === "pending");
    if (hasPendingItems) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Cannot complete checklist with pending items",
        },
      });
    }

    // Determine final status
    const hasFailedItems = checklist.items.some((item) => item.result === "fail");
    const finalStatus = hasFailedItems ? "failed" : "passed";

    const updated = await fastify.prisma.fipChecklist.update({
      where: { id },
      data: {
        status: finalStatus,
        inspectedBy: (request.user as { id: string }).id,
        inspectedAt: new Date(),
      },
    });

    return reply.send({ success: true, data: updated });
  });

  // Delete FIP checklist
  fastify.delete("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };

    const result = await fastify.prisma.fipChecklist.deleteMany({
      where: {
        id,
        tenantId: (request.user as { tenantId: string }).tenantId,
      },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "FIP Checklist not found" },
      });
    }

    return reply.send({ success: true });
  });
};
