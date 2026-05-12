import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import {
  CreateDumpsterSwapSchema,
  UpdateDumpsterSwapSchema,
} from "@buildtrack/shared";

export const wasteManagementRoutes: FastifyPluginAsync = async (fastify) => {
  // List all dumpster swaps for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const swaps = await fastify.prisma.dumpsterSwap.findMany({
      where: { projectId, tenantId },
      include: {
        logger: { select: { id: true, name: true } },
      },
      orderBy: { swapDate: "desc" },
    });

    return reply.send({ success: true, data: swaps });
  });

  // Get aggregated summary for a project
  fastify.get("/projects/:projectId/summary", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const swaps = await fastify.prisma.dumpsterSwap.findMany({
      where: { projectId, tenantId },
      select: {
        disposalMethod: true,
        actualTons: true,
        estimatedTons: true,
        cost: true,
      },
    });

    let totalTons = 0;
    let recycledTons = 0;
    let totalCost = 0;
    const byMethod: Record<string, { count: number; tons: number; cost: number }> = {};

    for (const swap of swaps) {
      const tons = Number(swap.actualTons ?? swap.estimatedTons ?? 0);
      const cost = Number(swap.cost ?? 0);

      totalTons += tons;
      totalCost += cost;

      if (!byMethod[swap.disposalMethod]) {
        byMethod[swap.disposalMethod] = { count: 0, tons: 0, cost: 0 };
      }
      byMethod[swap.disposalMethod].count += 1;
      byMethod[swap.disposalMethod].tons += tons;
      byMethod[swap.disposalMethod].cost += cost;

      if (swap.disposalMethod === "recycling" || swap.disposalMethod === "donation" || swap.disposalMethod === "compost") {
        recycledTons += tons;
      }
    }

    const recyclingRate = totalTons > 0 ? Math.round((recycledTons / totalTons) * 100) : 0;

    return reply.send({
      success: true,
      data: {
        totalSwaps: swaps.length,
        totalTons: Math.round(totalTons * 100) / 100,
        recycledTons: Math.round(recycledTons * 100) / 100,
        recyclingRate,
        totalCost: Math.round(totalCost * 100) / 100,
        byMethod,
      },
    });
  });

  // Get single swap detail
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const swap = await fastify.prisma.dumpsterSwap.findFirst({
      where: { id, tenantId },
      include: {
        logger: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
      },
    });

    if (!swap) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Dumpster swap not found" },
      });
    }

    return reply.send({ success: true, data: swap });
  });

  // Create a new dumpster swap
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = CreateDumpsterSwapSchema.parse(request.body);

    // Verify project access
    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });
    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    // Auto-generate swap number
    const count = await fastify.prisma.dumpsterSwap.count({
      where: { projectId: body.projectId },
    });
    const swapNumber = `WM-${String(count + 1).padStart(3, "0")}`;

    const swap = await fastify.prisma.dumpsterSwap.create({
      data: {
        tenantId,
        projectId: body.projectId,
        swapNumber,
        swapDate: new Date(body.swapDate),
        haulerCompany: body.haulerCompany,
        dumpsterSize: body.dumpsterSize,
        wasteType: body.wasteType,
        disposalMethod: body.disposalMethod,
        estimatedTons: body.estimatedTons,
        actualTons: body.actualTons,
        cost: body.cost,
        ticketNumber: body.ticketNumber,
        location: body.location,
        notes: body.notes,
        loggedBy: userId,
      },
      include: {
        logger: { select: { id: true, name: true } },
      },
    });

    return reply.status(201).send({ success: true, data: swap });
  });

  // Update swap details
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = UpdateDumpsterSwapSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };
    if (body.swapDate) {
      updateData.swapDate = new Date(body.swapDate);
    }

    const result = await fastify.prisma.dumpsterSwap.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Dumpster swap not found" },
      });
    }

    const updated = await fastify.prisma.dumpsterSwap.findFirst({
      where: { id },
      include: {
        logger: { select: { id: true, name: true } },
      },
    });

    return reply.send({ success: true, data: updated });
  });

  // Delete a swap record
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.dumpsterSwap.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Dumpster swap not found" },
      });
    }

    return reply.status(204).send();
  });
};
