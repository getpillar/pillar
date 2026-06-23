import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as WeatherDelayService from "../services/weather-delay.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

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
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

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

    const result = await WeatherDelayService.getWeatherDelays(
      projectId,
      tenantId,
      queryResult.data,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId/summary", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await WeatherDelayService.getWeatherDelaySummary(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await WeatherDelayService.getWeatherDelayById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Weather delay not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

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

    const result = await WeatherDelayService.createWeatherDelay({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateWeatherDelaySchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await WeatherDelayService.updateWeatherDelay(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Weather delay not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await WeatherDelayService.deleteWeatherDelay(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Weather delay not found" },
      });
    }

    return reply.status(204).send();
  });
};
