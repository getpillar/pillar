import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";

const WEATHER_TYPES = [
  "rain",
  "snow",
  "ice",
  "extreme_heat",
  "extreme_cold",
  "wind",
  "flooding",
  "lightning",
  "hurricane",
  "other",
] as const;

const createWeatherDelaySchema = z.object({
  projectId: z.string().uuid(),
  delayDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "Invalid date string",
  }),
  weatherType: z.enum(WEATHER_TYPES),
  hoursLost: z.number().positive().max(24),
  fullDayLost: z.boolean().optional(),
  description: z.string().optional(),
  impactedTrades: z.string().optional(),
  reportedToOwner: z.boolean().optional(),
  dailyReportId: z.string().uuid().optional(),
});

const updateWeatherDelaySchema = createWeatherDelaySchema
  .partial()
  .omit({ projectId: true });

const getWeatherDelaysQuerySchema = z.object({
  weatherType: z.enum(WEATHER_TYPES).optional(),
  startDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "Invalid date string",
    })
    .optional(),
  endDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "Invalid date string",
    })
    .optional(),
});

export const weatherDelayRoutes: FastifyPluginAsync = async (fastify) => {
  // List weather delays for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const queryResult = getWeatherDelaysQuerySchema.safeParse(request.query);
    if (!queryResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query parameters",
        },
      });
    }
    const { weatherType, startDate, endDate } = queryResult.data;

    const weatherDelays = await fastify.prisma.weatherDelay.findMany({
      where: {
        projectId,
        tenantId,
        ...(weatherType && { weatherType }),
        ...((startDate || endDate) && {
          delayDate: {
            ...(startDate && { gte: new Date(startDate) }),
            ...(endDate && { lte: new Date(endDate) }),
          },
        }),
      },
      include: {
        documenter: { select: { id: true, name: true } },
        dailyReport: { select: { id: true, reportDate: true } },
      },
      orderBy: [{ delayDate: "desc" }],
    });

    return reply.send({ success: true, data: weatherDelays });
  });

  // Summary: aggregate total delays for schedule extension justification
  fastify.get("/projects/:projectId/summary", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const delays = await fastify.prisma.weatherDelay.findMany({
      where: { projectId, tenantId },
      select: {
        weatherType: true,
        hoursLost: true,
        fullDayLost: true,
      },
    });

    const byType: Record<string, { count: number; hoursLost: number }> = {};
    let totalHoursLost = 0;
    let totalFullDaysLost = 0;

    for (const delay of delays) {
      const hours = Number(delay.hoursLost);
      totalHoursLost += hours;
      if (delay.fullDayLost) totalFullDaysLost++;

      if (!byType[delay.weatherType]) {
        byType[delay.weatherType] = { count: 0, hoursLost: 0 };
      }
      byType[delay.weatherType].count++;
      byType[delay.weatherType].hoursLost += hours;
    }

    return reply.send({
      success: true,
      data: {
        totalDelays: delays.length,
        totalHoursLost,
        totalFullDaysLost,
        byType,
      },
    });
  });

  // Get single weather delay
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const delay = await fastify.prisma.weatherDelay.findFirst({
      where: { id, tenantId },
      include: {
        project: { select: { id: true, name: true } },
        documenter: { select: { id: true, name: true } },
        dailyReport: { select: { id: true, reportDate: true } },
      },
    });

    if (!delay) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Weather delay not found" },
      });
    }

    return reply.send({ success: true, data: delay });
  });

  // Create weather delay
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createWeatherDelaySchema.parse(request.body);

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

    const delay = await fastify.prisma.weatherDelay.create({
      data: {
        ...body,
        tenantId,
        delayDate: new Date(body.delayDate),
        documentedBy: userId,
      },
      include: {
        documenter: { select: { id: true, name: true } },
      },
    });

    return reply.status(201).send({ success: true, data: delay });
  });

  // Update weather delay
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateWeatherDelaySchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };
    if (body.delayDate) updateData.delayDate = new Date(body.delayDate);

    const result = await fastify.prisma.weatherDelay.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Weather delay not found" },
      });
    }

    const updated = await fastify.prisma.weatherDelay.findFirst({
      where: { id },
      include: {
        documenter: { select: { id: true, name: true } },
        dailyReport: { select: { id: true, reportDate: true } },
      },
    });
    return reply.send({ success: true, data: updated });
  });

  // Delete weather delay
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.weatherDelay.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Weather delay not found" },
      });
    }

    return reply.status(204).send();
  });
};
