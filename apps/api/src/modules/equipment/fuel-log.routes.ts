import { FastifyInstance } from "fastify";
import { prisma } from "@buildtrack/database";
import { createFuelLogSchema, updateFuelLogSchema, EMISSION_FACTORS } from "@buildtrack/shared";
import { z } from "zod";

// ── CO₂ Computation ──────────────────────────────────────────────────────────

function computeCo2(fuelType: string, gallons: number): number {
  const factor = EMISSION_FACTORS[fuelType as keyof typeof EMISSION_FACTORS] ?? 0;
  return parseFloat((gallons * factor).toFixed(2));
}

// ── Route Plugin ─────────────────────────────────────────────────────────────

export async function fuelLogRoutes(fastify: FastifyInstance) {
  // GET /fuel-logs/equipment/:equipmentId — list logs for one equipment item
  fastify.get(
    "/equipment/:equipmentId",
    {
      schema: {
        params: z.object({ equipmentId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          fuelType: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        }),
      },
    },
    async (request, reply) => {
      const { equipmentId } = request.params as { equipmentId: string };
      const { from, to, fuelType, page, limit } = request.query as {
        from?: string;
        to?: string;
        fuelType?: string;
        page: number;
        limit: number;
      };
      const tenantId = request.tenantId!;

      const where: Record<string, unknown> = { equipmentId, tenantId };
      if (fuelType) where.fuelType = fuelType;
      if (from || to) {
        where.fuelDate = {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        };
      }

      const [logs, total] = await Promise.all([
        prisma.fuelLog.findMany({
          where,
          orderBy: { fuelDate: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.fuelLog.count({ where }),
      ]);

      return reply.send({ data: logs, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    }
  );

  // GET /fuel-logs/projects/:projectId — list logs for a project
  fastify.get(
    "/projects/:projectId",
    {
      schema: {
        params: z.object({ projectId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const { from, to, page, limit } = request.query as { from?: string; to?: string; page: number; limit: number };
      const tenantId = request.tenantId!;

      const where: Record<string, unknown> = { projectId, tenantId };
      if (from || to) {
        where.fuelDate = {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        };
      }

      const [logs, total] = await Promise.all([
        prisma.fuelLog.findMany({
          where,
          include: { equipment: { select: { id: true, name: true, assetTag: true, category: true } } },
          orderBy: { fuelDate: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.fuelLog.count({ where }),
      ]);

      return reply.send({ data: logs, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    }
  );

  // GET /fuel-logs/summary/equipment/:equipmentId — aggregate summary
  fastify.get(
    "/summary/equipment/:equipmentId",
    {
      schema: { params: z.object({ equipmentId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { equipmentId } = request.params as { equipmentId: string };
      const tenantId = request.tenantId!;

      const logs = await prisma.fuelLog.findMany({
        where: { equipmentId, tenantId },
        select: { fuelType: true, gallons: true, totalCost: true, co2Pounds: true },
      });

      const byFuelTypeMap = new Map<string, { gallons: number; co2Pounds: number; cost: number }>();
      let totalGallons = 0;
      let totalCost = 0;
      let totalCo2Pounds = 0;

      for (const log of logs) {
        const g = log.gallons.toNumber();
        const c = log.totalCost?.toNumber() ?? 0;
        const co2 = log.co2Pounds?.toNumber() ?? 0;
        totalGallons += g;
        totalCost += c;
        totalCo2Pounds += co2;

        const existing = byFuelTypeMap.get(log.fuelType) ?? { gallons: 0, co2Pounds: 0, cost: 0 };
        byFuelTypeMap.set(log.fuelType, {
          gallons: existing.gallons + g,
          co2Pounds: existing.co2Pounds + co2,
          cost: existing.cost + c,
        });
      }

      const byFuelType = Array.from(byFuelTypeMap.entries()).map(([fuelType, agg]) => ({ fuelType, ...agg }));

      return reply.send({
        data: {
          totalGallons: parseFloat(totalGallons.toFixed(2)),
          totalCost: parseFloat(totalCost.toFixed(2)),
          totalCo2Pounds: parseFloat(totalCo2Pounds.toFixed(2)),
          logCount: logs.length,
          byFuelType,
        },
      });
    }
  );

  // GET /fuel-logs/summary/projects/:projectId — project-level summary
  fastify.get(
    "/summary/projects/:projectId",
    {
      schema: { params: z.object({ projectId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = request.tenantId!;

      const logs = await prisma.fuelLog.findMany({
        where: { projectId, tenantId },
        select: { fuelType: true, gallons: true, totalCost: true, co2Pounds: true },
      });

      const byFuelTypeMap = new Map<string, { gallons: number; co2Pounds: number; cost: number }>();
      let totalGallons = 0;
      let totalCost = 0;
      let totalCo2Pounds = 0;

      for (const log of logs) {
        const g = log.gallons.toNumber();
        const c = log.totalCost?.toNumber() ?? 0;
        const co2 = log.co2Pounds?.toNumber() ?? 0;
        totalGallons += g;
        totalCost += c;
        totalCo2Pounds += co2;

        const existing = byFuelTypeMap.get(log.fuelType) ?? { gallons: 0, co2Pounds: 0, cost: 0 };
        byFuelTypeMap.set(log.fuelType, {
          gallons: existing.gallons + g,
          co2Pounds: existing.co2Pounds + co2,
          cost: existing.cost + c,
        });
      }

      return reply.send({
        data: {
          totalGallons: parseFloat(totalGallons.toFixed(2)),
          totalCost: parseFloat(totalCost.toFixed(2)),
          totalCo2Pounds: parseFloat(totalCo2Pounds.toFixed(2)),
          logCount: logs.length,
          byFuelType: Array.from(byFuelTypeMap.entries()).map(([fuelType, agg]) => ({ fuelType, ...agg })),
        },
      });
    }
  );

  // GET /fuel-logs/:id — single log
  fastify.get(
    "/:id",
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const log = await prisma.fuelLog.findFirst({ where: { id, tenantId: request.tenantId! } });
      if (!log) return reply.status(404).send({ error: { message: "Fuel log not found" } });
      return reply.send({ data: log });
    }
  );

  // POST /fuel-logs — create
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId!;
    const body = createFuelLogSchema.parse(request.body);

    // Verify equipment exists under this tenant
    const equipment = await prisma.equipment.findFirst({ where: { id: body.equipmentId, tenantId } });
    if (!equipment) return reply.status(404).send({ error: { message: "Equipment not found" } });

    const co2Pounds = computeCo2(body.fuelType, body.gallons);

    const log = await prisma.fuelLog.create({
      data: {
        tenantId,
        equipmentId: body.equipmentId,
        projectId: body.projectId ?? null,
        fuelDate: new Date(body.fuelDate),
        fuelType: body.fuelType,
        gallons: body.gallons,
        costPerGallon: body.costPerGallon ?? null,
        totalCost: body.totalCost ?? null,
        receiptUrl: body.receiptUrl ?? null,
        meterReading: body.meterReading ?? null,
        meterUnit: body.meterUnit ?? null,
        fuelSource: body.fuelSource,
        vendorName: body.vendorName ?? null,
        co2Pounds,
        notes: body.notes ?? null,
        loggedBy: (request.user as { id: string }).id,
      },
    });

    return reply.status(201).send({ data: log });
  });

  // PATCH /fuel-logs/:id — update
  fastify.patch(
    "/:id",
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;
      const body = updateFuelLogSchema.parse(request.body);

      const existing = await prisma.fuelLog.findFirst({ where: { id, tenantId } });
      if (!existing) return reply.status(404).send({ error: { message: "Fuel log not found" } });

      const updated = await prisma.fuelLog.update({
        where: { id },
        data: {
          ...(body.fuelDate ? { fuelDate: new Date(body.fuelDate) } : {}),
          ...(body.fuelType !== undefined ? { fuelType: body.fuelType } : {}),
          ...(body.gallons !== undefined ? { gallons: body.gallons } : {}),
          ...(body.costPerGallon !== undefined ? { costPerGallon: body.costPerGallon } : {}),
          ...(body.totalCost !== undefined ? { totalCost: body.totalCost } : {}),
          ...(body.receiptUrl !== undefined ? { receiptUrl: body.receiptUrl } : {}),
          ...(body.meterReading !== undefined ? { meterReading: body.meterReading } : {}),
          ...(body.meterUnit !== undefined ? { meterUnit: body.meterUnit } : {}),
          ...(body.fuelSource !== undefined ? { fuelSource: body.fuelSource } : {}),
          ...(body.vendorName !== undefined ? { vendorName: body.vendorName } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          // Recompute co2 if fuelType or gallons changed
          co2Pounds: computeCo2(
            body.fuelType ?? existing.fuelType,
            body.gallons ?? existing.gallons.toNumber()
          ),
        },
      });

      return reply.send({ data: updated });
    }
  );

  // DELETE /fuel-logs/:id
  fastify.delete(
    "/:id",
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const existing = await prisma.fuelLog.findFirst({ where: { id, tenantId: request.tenantId! } });
      if (!existing) return reply.status(404).send({ error: { message: "Fuel log not found" } });
      await prisma.fuelLog.delete({ where: { id } });
      return reply.status(204).send();
    }
  );
}
