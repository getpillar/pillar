import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import {
  CreateWeatherDelaySchema,
  UpdateWeatherDelaySchema,
  WeatherDelayQuerySchema,
} from "@pillar/shared";
import { generatePdfBuffer } from "@/common/integrations/pdf-generator.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

const weatherDelayTags = ["Reports", "Weather Delays"];

export const weatherDelayRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // 1. List weather delays for a project
  fastify.get(
    "/projects/:projectId",
    {
      schema: {
        tags: weatherDelayTags,
        summary: "List Weather Delays for a Project",
        description:
          "Retrieve weather delays associated with a project, with optional weather type and date range filters.",
        params: projectIdParamSchema,
        querystring: WeatherDelayQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? WeatherDelayQuerySchema.parse(rawQuery)
          : undefined;

      const result = await WeatherDelayService.getWeatherDelays(
        projectId,
        tenantId,
        query,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 2. Weather delay statistics summary
  fastify.get(
    "/projects/:projectId/summary",
    {
      schema: {
        tags: weatherDelayTags,
        summary: "Get Weather Delay Summary",
        description:
          "Calculates aggregate weather delay metrics including total hours lost and breakdown by type.",
        params: projectIdParamSchema,
      },
    },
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

  // 3. Download weather delay summary PDF
  fastify.get(
    "/projects/:projectId/summary/pdf",
    {
      schema: {
        tags: weatherDelayTags,
        summary: "Download Weather Delay Summary PDF",
        description:
          "Generates and streams a PDF summary of weather delay statistics for a project.",
        params: projectIdParamSchema,
      },
    },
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

      const docDefinition = {
        defaultStyle: { font: "Roboto", fontSize: 10 },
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

      const pdfBuffer = await generatePdfBuffer(
        docDefinition as unknown as Parameters<typeof generatePdfBuffer>[0],
      );

      reply.header("Content-Type", "application/pdf");
      reply.header(
        "Content-Disposition",
        `attachment; filename="Weather_Delay_Summary.pdf"`,
      );

      return reply.send(pdfBuffer);
    },
  );

  // 4. Get a specific weather delay by ID
  fastify.get(
    "/:id",
    {
      schema: {
        tags: weatherDelayTags,
        summary: "Get Weather Delay by ID",
        description: "Retrieve details of a specific weather delay event.",
        params: idParamSchema,
      },
    },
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

  // 5. Log a new weather delay
  fastify.post(
    "/",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: weatherDelayTags,
        summary: "Log a Weather Delay",
        description:
          "Record a weather delay event with hours lost, weather type, and impacted trades.",
        body: CreateWeatherDelaySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateWeatherDelaySchema.parse(request.body);

      const result = await WeatherDelayService.createWeatherDelay({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "DAILY_REPORT_NOT_FOUND") {
        return sendNotFound(reply, "Daily report");
      }

      return sendCreated(reply, result.data);
    },
  );

  // 6. Update an existing weather delay
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: weatherDelayTags,
        summary: "Update Weather Delay",
        description: "Update details of an existing weather delay record.",
        params: idParamSchema,
        body: UpdateWeatherDelaySchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateWeatherDelaySchema.parse(request.body);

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

  // 7. Soft-delete a weather delay
  fastify.delete(
    "/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: weatherDelayTags,
        summary: "Delete Weather Delay",
        description: "Soft-delete an existing weather delay record.",
        params: idParamSchema,
      },
    },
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
