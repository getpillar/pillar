import { FastifyInstance } from "fastify";
import { prisma } from "@buildtrack/database";
import { createMileageLogSchema, updateMileageLogSchema } from "@buildtrack/shared";
import { z } from "zod";

// ── Route Plugin ─────────────────────────────────────────────────────────────

export async function mileageLogRoutes(fastify: FastifyInstance) {
  // GET /mileage-logs/equipment/:equipmentId — list logs for a vehicle
  fastify.get(
    "/equipment/:equipmentId",
    {
      schema: {
        params: z.object({ equipmentId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          tripType: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        }),
      },
    },
    async (request, reply) => {
      const { equipmentId } = request.params as { equipmentId: string };
      const { from, to, tripType, page, limit } = request.query as {
        from?: string;
        to?: string;
        tripType?: string;
        page: number;
        limit: number;
      };
      const tenantId = request.tenantId!;

      const where: Record<string, unknown> = { equipmentId, tenantId };
      if (tripType) where.tripType = tripType;
      if (from || to) {
        where.tripDate = {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        };
      }

      const [logs, total] = await Promise.all([
        prisma.mileageLog.findMany({
          where,
          orderBy: { tripDate: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.mileageLog.count({ where }),
      ]);

      return reply.send({ data: logs, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    }
  );

  // GET /mileage-logs/projects/:projectId — list logs for a project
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
        where.tripDate = {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        };
      }

      const [logs, total] = await Promise.all([
        prisma.mileageLog.findMany({
          where,
          include: { equipment: { select: { id: true, name: true, assetTag: true } } },
          orderBy: { tripDate: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.mileageLog.count({ where }),
      ]);

      return reply.send({ data: logs, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    }
  );

  // GET /mileage-logs/summary/yearly — annual breakdown for tax reporting
  fastify.get(
    "/summary/yearly",
    {
      schema: {
        querystring: z.object({
          year: z.coerce.number().int().min(2020).default(new Date().getFullYear()),
        }),
      },
    },
    async (request, reply) => {
      const { year } = request.query as { year: number };
      const tenantId = request.tenantId!;

      const logs = await prisma.mileageLog.findMany({
        where: {
          tenantId,
          tripDate: {
            gte: new Date(`${year}-01-01`),
            lte: new Date(`${year}-12-31`),
          },
        },
        select: { tripDate: true, tripType: true, totalMiles: true, deductionAmount: true },
        orderBy: { tripDate: "asc" },
      });

      // Group by month
      const byMonthMap = new Map<string, { miles: number; deduction: number; trips: number }>();

      let totalMiles = 0;
      let businessMiles = 0;
      let totalDeduction = 0;

      for (const log of logs) {
        const month = log.tripDate.toISOString().slice(0, 7); // "2024-01"
        const miles = log.totalMiles.toNumber();
        const deduction = log.deductionAmount?.toNumber() ?? 0;

        totalMiles += miles;
        if (log.tripType === "business") {
          businessMiles += miles;
          totalDeduction += deduction;
        }

        const existing = byMonthMap.get(month) ?? { miles: 0, deduction: 0, trips: 0 };
        byMonthMap.set(month, {
          miles: existing.miles + (log.tripType === "business" ? miles : 0),
          deduction: existing.deduction + deduction,
          trips: existing.trips + 1,
        });
      }

      const byMonth = Array.from(byMonthMap.entries()).map(([m, agg]) => ({ month: m, ...agg }));

      return reply.send({
        data: {
          totalMiles: parseFloat(totalMiles.toFixed(1)),
          businessMiles: parseFloat(businessMiles.toFixed(1)),
          totalDeduction: parseFloat(totalDeduction.toFixed(2)),
          tripCount: logs.length,
          byMonth,
        },
      });
    }
  );

  // GET /mileage-logs/:id — single log
  fastify.get(
    "/:id",
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const log = await prisma.mileageLog.findFirst({ where: { id, tenantId: request.tenantId! } });
      if (!log) return reply.status(404).send({ error: { message: "Mileage log not found" } });
      return reply.send({ data: log });
    }
  );

  // POST /mileage-logs — create
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId!;
    const body = createMileageLogSchema.parse(request.body);

    const equipment = await prisma.equipment.findFirst({ where: { id: body.equipmentId, tenantId } });
    if (!equipment) return reply.status(404).send({ error: { message: "Equipment not found" } });

    const totalMiles = parseFloat((body.odometerEnd - body.odometerStart).toFixed(1));
    if (totalMiles <= 0) {
      return reply.status(400).send({ error: { message: "odometerEnd must be greater than odometerStart" } });
    }

    const irsRate = body.irsRate;
    const deductionAmount =
      body.tripType === "business" ? parseFloat((totalMiles * irsRate).toFixed(2)) : null;

    const log = await prisma.mileageLog.create({
      data: {
        tenantId,
        equipmentId: body.equipmentId,
        projectId: body.projectId ?? null,
        tripDate: new Date(body.tripDate),
        purpose: body.purpose,
        odometerStart: body.odometerStart,
        odometerEnd: body.odometerEnd,
        totalMiles,
        fromLocation: body.fromLocation ?? null,
        toLocation: body.toLocation ?? null,
        isRoundTrip: body.isRoundTrip,
        irsRate,
        deductionAmount,
        tripType: body.tripType,
        notes: body.notes ?? null,
        loggedBy: (request.user as { id: string }).id,
      },
    });

    return reply.status(201).send({ data: log });
  });

  // PATCH /mileage-logs/:id — update
  fastify.patch(
    "/:id",
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;
      const body = updateMileageLogSchema.parse(request.body);

      const existing = await prisma.mileageLog.findFirst({ where: { id, tenantId } });
      if (!existing) return reply.status(404).send({ error: { message: "Mileage log not found" } });

      const newStart = body.odometerStart ?? existing.odometerStart.toNumber();
      const newEnd = body.odometerEnd ?? existing.odometerEnd.toNumber();
      const totalMiles = parseFloat((newEnd - newStart).toFixed(1));
      const irsRate = body.irsRate ?? existing.irsRate.toNumber();
      const tripType = body.tripType ?? existing.tripType;
      const deductionAmount = tripType === "business" ? parseFloat((totalMiles * irsRate).toFixed(2)) : null;

      const updated = await prisma.mileageLog.update({
        where: { id },
        data: {
          ...(body.tripDate ? { tripDate: new Date(body.tripDate) } : {}),
          ...(body.purpose !== undefined ? { purpose: body.purpose } : {}),
          odometerStart: newStart,
          odometerEnd: newEnd,
          totalMiles,
          ...(body.fromLocation !== undefined ? { fromLocation: body.fromLocation } : {}),
          ...(body.toLocation !== undefined ? { toLocation: body.toLocation } : {}),
          ...(body.isRoundTrip !== undefined ? { isRoundTrip: body.isRoundTrip } : {}),
          irsRate,
          deductionAmount,
          tripType,
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        },
      });

      return reply.send({ data: updated });
    }
  );

  // DELETE /mileage-logs/:id
  fastify.delete(
    "/:id",
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const existing = await prisma.mileageLog.findFirst({ where: { id, tenantId: request.tenantId! } });
      if (!existing) return reply.status(404).send({ error: { message: "Mileage log not found" } });
      await prisma.mileageLog.delete({ where: { id } });
      return reply.status(204).send();
    }
  );
}
