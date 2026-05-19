import { FastifyInstance } from "fastify";
import { prisma } from "@buildtrack/database";
import { createVendorPerformanceLogSchema, CreateVendorPerformanceLogInput } from "@buildtrack/shared";
import { z } from "zod";

// ── Score computation helper ─────────────────────────────────────────────────

interface ScoreEntry {
  score: number;
  weight: { toNumber: () => number } | number;
}

function weightedAvg(entries: ScoreEntry[]): number | null {
  if (entries.length === 0) return null;
  const total = entries.reduce((s, e) => {
    const w = typeof e.weight === "number" ? e.weight : e.weight.toNumber();
    return s + w;
  }, 0);
  if (total === 0) return null;
  const sum = entries.reduce((s, e) => {
    const w = typeof e.weight === "number" ? e.weight : e.weight.toNumber();
    return s + e.score * w;
  }, 0);
  return sum / total;
}

function riskCategory(overall: number): "low" | "medium" | "high" | "critical" {
  if (overall >= 80) return "low";
  if (overall >= 60) return "medium";
  if (overall >= 40) return "high";
  return "critical";
}

async function computeVendorScore(vendorId: string, tenantId: string) {
  const logs = await prisma.vendorPerformanceLog.findMany({
    where: { vendorId, tenantId },
    orderBy: { loggedAt: "desc" },
  });

  const delivery = logs.filter((l) => l.category.startsWith("delivery_"));
  const quality = logs.filter((l) => l.category.startsWith("quality_"));
  const price = logs.filter((l) => l.category.startsWith("price_"));

  const deliveryScore = weightedAvg(delivery as ScoreEntry[]);
  const qualityScore = weightedAvg(quality as ScoreEntry[]);
  const priceScore = weightedAvg(price as ScoreEntry[]);

  // Weighted blend: 40% delivery + 35% quality + 25% price
  const overall =
    (deliveryScore ?? 50) * 0.4 +
    (qualityScore ?? 50) * 0.35 +
    (priceScore ?? 50) * 0.25;

  return {
    deliveryScore,
    qualityScore,
    priceScore,
    overall,
    riskCategory: riskCategory(overall),
    totalLogs: logs.length,
    lastLoggedAt: logs[0]?.loggedAt ?? null,
  };
}

// ── Route plugin ─────────────────────────────────────────────────────────────

export async function vendorRiskRoutes(fastify: FastifyInstance) {
  // GET /vendor-risk/leaderboard — all vendors ranked by overall score
  fastify.get("/leaderboard", async (request, reply) => {
    const tenantId = request.tenantId!;

    const vendors = await prisma.vendor.findMany({
      where: { tenantId, isActive: true },
      select: {
        id: true,
        companyName: true,
        category: true,
        overallScore: true,
        deliveryScore: true,
        qualityScore: true,
        priceScore: true,
        riskCategory: true,
        lastScoredAt: true,
        _count: { select: { performanceLogs: true } },
      },
      orderBy: { overallScore: "desc" },
    });

    const leaderboard = vendors.map((v) => ({
      vendorId: v.id,
      companyName: v.companyName,
      category: v.category,
      overallScore: v.overallScore ? Number(v.overallScore) : 50,
      deliveryScore: v.deliveryScore ? Number(v.deliveryScore) : null,
      qualityScore: v.qualityScore ? Number(v.qualityScore) : null,
      priceScore: v.priceScore ? Number(v.priceScore) : null,
      riskCategory: (v.riskCategory as "low" | "medium" | "high" | "critical") ?? "low",
      totalLogs: v._count.performanceLogs,
      lastScoredAt: v.lastScoredAt,
    }));

    return reply.send({ data: leaderboard });
  });

  // GET /vendor-risk/vendors/:vendorId/profile — computed risk profile
  fastify.get(
    "/vendors/:vendorId/profile",
    {
      schema: { params: z.object({ vendorId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const tenantId = request.tenantId!;

      const vendor = await prisma.vendor.findFirst({
        where: { id: vendorId, tenantId },
        select: { id: true, companyName: true, category: true },
      });

      if (!vendor) {
        return reply.status(404).send({ error: { message: "Vendor not found" } });
      }

      const scores = await computeVendorScore(vendorId, tenantId);

      return reply.send({
        data: {
          vendorId: vendor.id,
          companyName: vendor.companyName,
          category: vendor.category,
          ...scores,
        },
      });
    }
  );

  // GET /vendor-risk/vendors/:vendorId/logs — paginated log history
  fastify.get(
    "/vendors/:vendorId/logs",
    {
      schema: {
        params: z.object({ vendorId: z.string().uuid() }),
        querystring: z.object({
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(20),
          category: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const { page, limit, category } = request.query as { page: number; limit: number; category?: string };
      const tenantId = request.tenantId!;

      const where = {
        vendorId,
        tenantId,
        ...(category ? { category } : {}),
      };

      const [logs, total] = await Promise.all([
        prisma.vendorPerformanceLog.findMany({
          where,
          orderBy: { loggedAt: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.vendorPerformanceLog.count({ where }),
      ]);

      return reply.send({ data: logs, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    }
  );

  // POST /vendor-risk/vendors/:vendorId/logs — log a performance event
  fastify.post(
    "/vendors/:vendorId/logs",
    {
      schema: { params: z.object({ vendorId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const tenantId = request.tenantId!;
      const body = createVendorPerformanceLogSchema.parse(request.body as CreateVendorPerformanceLogInput);

      const vendor = await prisma.vendor.findFirst({ where: { id: vendorId, tenantId } });
      if (!vendor) return reply.status(404).send({ error: { message: "Vendor not found" } });

      const log = await prisma.vendorPerformanceLog.create({
        data: {
          tenantId,
          vendorId,
          purchaseOrderId: body.purchaseOrderId ?? null,
          category: body.category,
          score: body.score,
          weight: body.weight ?? 1,
          notes: body.notes ?? null,
          daysVariance: body.daysVariance ?? null,
          amountVariance: body.amountVariance ?? null,
          loggedBy: (request.user as { id: string }).id,
        },
      });

      return reply.status(201).send({ data: log });
    }
  );

  // POST /vendor-risk/vendors/:vendorId/recalculate — recompute & persist scores
  fastify.post(
    "/vendors/:vendorId/recalculate",
    {
      schema: { params: z.object({ vendorId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const tenantId = request.tenantId!;

      const vendor = await prisma.vendor.findFirst({ where: { id: vendorId, tenantId } });
      if (!vendor) return reply.status(404).send({ error: { message: "Vendor not found" } });

      const scores = await computeVendorScore(vendorId, tenantId);

      const updated = await prisma.vendor.update({
        where: { id: vendorId },
        data: {
          deliveryScore: scores.deliveryScore,
          qualityScore: scores.qualityScore,
          priceScore: scores.priceScore,
          overallScore: scores.overall,
          riskCategory: scores.riskCategory,
          lastScoredAt: new Date(),
        },
      });

      return reply.send({ data: { ...scores, vendorId, companyName: updated.companyName } });
    }
  );

  // GET /vendor-risk/concentration/:projectId — concentration risk per project
  fastify.get(
    "/concentration/:projectId",
    {
      schema: { params: z.object({ projectId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = request.tenantId!;

      // Manual aggregate: group by vendorId/vendorName using findMany + reduce
      const pos = await prisma.purchaseOrder.findMany({
        where: { projectId, tenantId, status: { notIn: ["void", "draft"] } },
        select: { vendorId: true, vendorName: true, totalAmount: true },
      });

      const vendorMap = new Map<
        string,
        { vendorId: string | null; vendorName: string | null; totalSpend: number; poCount: number }
      >();

      for (const po of pos) {
        const key = po.vendorId ?? "__unassigned__";
        const existing = vendorMap.get(key) ?? {
          vendorId: po.vendorId,
          vendorName: po.vendorName,
          totalSpend: 0,
          poCount: 0,
        };
        existing.totalSpend += po.totalAmount.toNumber();
        existing.poCount += 1;
        vendorMap.set(key, existing);
      }

      const totalProjectSpend = Array.from(vendorMap.values()).reduce(
        (s, v) => s + v.totalSpend,
        0
      );

      const vendors = Array.from(vendorMap.values()).map((v) => {
        const concentrationPct =
          totalProjectSpend > 0 ? (v.totalSpend / totalProjectSpend) * 100 : 0;
        return {
          ...v,
          concentrationPct: Math.round(concentrationPct * 10) / 10,
          isHighRisk: concentrationPct > 40,
        };
      });

      vendors.sort((a, b) => b.totalSpend - a.totalSpend);

      return reply.send({
        data: {
          projectId,
          totalProjectSpend,
          vendors,
          hasHighRisk: vendors.some((v) => v.isHighRisk),
        },
      });
    }
  );
}
