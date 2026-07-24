import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import PdfPrinter from "pdfmake";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as WeatherDelayService from "@/modules/reports/services/weather-delay.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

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
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const queryResult = getWeatherDelaysQuerySchema.safeParse(request.query);
      if (!queryResult.success) {
        return sendBadRequest(
          reply,
          "VALIDATION_ERROR",
          "Invalid query parameters",
        );
      }

      const result = await WeatherDelayService.getWeatherDelays(
        projectId,
        tenantId,
        queryResult.data,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/summary",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WeatherDelayService.getWeatherDelaySummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/summary/pdf",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WeatherDelayService.getWeatherDelaySummary(
        projectId,
        tenantId,
      );

      const project = await fastify.prisma.project.findUnique({
        where: { id: projectId, tenantId },
      });

      const summary = result.data;

      const fonts = {
        Helvetica: {
          normal: "Helvetica",
          bold: "Helvetica-Bold",
          italics: "Helvetica-Oblique",
          bolditalics: "Helvetica-BoldOblique",
        },
      };
      const printer = new (PdfPrinter as unknown as {
        new (fonts: Record<string, unknown>): {
          createPdfKitDocument: (doc: unknown) => NodeJS.ReadableStream;
        };
      })(fonts);

      const breakdownBody: (string | { text: string; bold?: boolean })[][] = [
        [
          { text: "Weather Type", bold: true },
          { text: "Occurrences", bold: true },
          { text: "Hours Lost", bold: true },
        ],
      ];

      for (const [type, stats] of Object.entries(summary.byType)) {
        breakdownBody.push([
          type,
          stats.count.toString(),
          stats.hoursLost.toString(),
        ]);
      }

      const docDefinition: Record<string, unknown> = {
        defaultStyle: { font: "Helvetica", fontSize: 10 },
        content: [
          {
            text: "WEATHER DELAY SUMMARY REPORT",
            style: "header",
            alignment: "center",
            margin: [0, 0, 0, 20],
          },
          {
            text: `PROJECT: ${project?.name || "Unknown"}`,
            margin: [0, 0, 0, 20],
          },

          {
            text: "OVERALL STATISTICS",
            style: "subheader",
            margin: [0, 0, 0, 10],
          },
          {
            text: `Total Delay Events: ${summary.totalDelays}`,
            margin: [0, 0, 0, 5],
          },
          {
            text: `Total Hours Lost: ${summary.totalHoursLost}`,
            margin: [0, 0, 0, 5],
          },
          {
            text: `Total Full Days Lost: ${summary.totalFullDaysLost}`,
            margin: [0, 0, 0, 20],
          },

          {
            text: "BREAKDOWN BY TYPE",
            style: "subheader",
            margin: [0, 0, 0, 10],
          },
          {
            table: {
              headerRows: 1,
              widths: ["*", "*", "*"],
              body: breakdownBody,
            },
          },
        ],
        styles: {
          header: { fontSize: 18, bold: true },
          subheader: { fontSize: 14, bold: true, fillColor: "#eeeeee" },
        },
      };

      const pdfDoc = printer.createPdfKitDocument(docDefinition);

      reply.header("Content-Type", "application/pdf");
      reply.header(
        "Content-Disposition",
        `attachment; filename="Weather_Delay_Summary.pdf"`,
      );

      return reply.send(pdfDoc);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WeatherDelayService.getWeatherDelayById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Weather delay");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createWeatherDelaySchema.parse(request.body);

      const result = await WeatherDelayService.createWeatherDelay({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateWeatherDelaySchema.parse(request.body);

      const result = await WeatherDelayService.updateWeatherDelay(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Weather delay");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WeatherDelayService.deleteWeatherDelay(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Weather delay");
      }

      return sendNoContent(reply);
    },
  );
};
