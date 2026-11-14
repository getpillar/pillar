import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import {
  CreateDailyReportSchema,
  UpdateDailyReportSchema,
  DailyReportsQuerySchema,
  DailyReportCalendarQuerySchema,
  FieldIntelligenceQuerySchema,
  ExecutiveSummaryBodySchema,
} from "@pillar/shared";
import { generatePdfBuffer } from "@/common/integrations/pdf-generator.js";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as DailyReportService from "@/modules/reports/services/daily-report.service.js";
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
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";

const dailyReportTags = ["Reports", "Daily Reports"];

export const dailyReportRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // 1. List daily reports for a project
  fastify.get(
    "/projects/:projectId",
    {
      schema: {
        tags: dailyReportTags,
        summary: "List Daily Reports for a Project",
        description:
          "Retrieve paginated daily construction reports with optional date range filters.",
        params: projectIdParamSchema,
        querystring: DailyReportsQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? DailyReportsQuerySchema.parse(rawQuery)
          : undefined;

      const result = await DailyReportService.getDailyReports({
        projectId,
        tenantId,
        startDate: query?.startDate,
        endDate: query?.endDate,
        page: query?.page,
        limit: query?.limit,
      });

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data || result);
    },
  );

  // 2. Get daily report by ID
  fastify.get(
    "/:id",
    {
      schema: {
        tags: dailyReportTags,
        summary: "Get Daily Report by ID",
        description:
          "Retrieve full daily construction report details including weather, photos, and author.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DailyReportService.getDailyReportById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Report");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 3. Download daily report as PDF
  fastify.get(
    "/:id/pdf",
    {
      schema: {
        tags: dailyReportTags,
        summary: "Download Daily Report PDF",
        description:
          "Generate and download a branded PDF document for the specified daily report.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DailyReportService.getDailyReportById(id, tenantId);

      if (result.error === "NOT_FOUND" || !result.data) {
        return sendNotFound(reply, "Report");
      }

      const report = result.data;

      const docDefinition = {
        defaultStyle: { font: "Roboto", fontSize: 10 },
        content: [
          {
            text: "DAILY CONSTRUCTION REPORT",
            style: "header",
            alignment: "center",
            margin: [0, 0, 0, 20],
          },
          {
            columns: [
              {
                width: "50%",
                text: `PROJECT: ${report.project?.name || "Unknown"}`,
              },
              {
                width: "50%",
                text: `DATE: ${report.reportDate.toISOString().split("T")[0]}`,
              },
            ],
            margin: [0, 0, 0, 10],
          },
          {
            columns: [
              {
                width: "50%",
                text: `PREPARED BY: ${report.author?.name || "Unknown"}`,
              },
              {
                width: "50%",
                text: `STATUS: ${report.supervisorSignOff ? "Signed Off" : "Draft"}`,
              },
            ],
            margin: [0, 0, 0, 20],
          },
          {
            text: "WEATHER & SITE CONDITIONS",
            style: "subheader",
            margin: [0, 0, 0, 10],
          },
          {
            table: {
              widths: ["*", "*", "*"],
              body: [
                [
                  { text: "Weather", bold: true },
                  { text: "Temperature", bold: true },
                  { text: "Humidity", bold: true },
                ],
                [
                  report.weather || "N/A",
                  report.temperature !== null
                    ? `${report.temperature}°F`
                    : "N/A",
                  report.humidity !== null ? `${report.humidity}%` : "N/A",
                ],
              ],
            },
            margin: [0, 0, 0, 20],
          },
          { text: "WORK SUMMARY", style: "subheader", margin: [0, 0, 0, 10] },
          {
            text: report.workSummary || "No work summary provided.",
            margin: [0, 0, 0, 20],
          },
          {
            text: "ISSUES & OBSERVATIONS",
            style: "subheader",
            margin: [0, 0, 0, 10],
          },
          {
            text: report.issues || "No issues reported.",
            margin: [0, 0, 0, 20],
          },
          { text: "SAFETY NOTES", style: "subheader", margin: [0, 0, 0, 10] },
          {
            text: report.safetyNotes || "No safety notes.",
            margin: [0, 0, 0, 20],
          },
          { text: "RESOURCES", style: "subheader", margin: [0, 0, 0, 10] },
          {
            table: {
              widths: ["*", "*"],
              body: [
                [
                  { text: "Total Workers", bold: true },
                  report.workersCount?.toString() || "0",
                ],
                [
                  { text: "Equipment Used", bold: true },
                  report.equipmentUsed || "None",
                ],
                [
                  { text: "Materials Used", bold: true },
                  report.materialsUsed || "None",
                ],
              ],
            },
            margin: [0, 0, 0, 20],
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
        `attachment; filename="Daily_Report_${report.reportDate.toISOString().split("T")[0]}.pdf"`,
      );

      return reply.send(pdfBuffer);
    },
  );

  // 4. Create daily report
  fastify.post(
    "/",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: dailyReportTags,
        summary: "Create Daily Report",
        description: "Create a new daily construction report for a project.",
        body: CreateDailyReportSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateDailyReportSchema.parse(request.body);

      const result = await DailyReportService.createDailyReport({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "DUPLICATE") {
        return sendConflict(
          reply,
          "DUPLICATE",
          "Report already exists for this date",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  // 5. Update daily report
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: dailyReportTags,
        summary: "Update Daily Report",
        description: "Update details of an existing daily construction report.",
        params: idParamSchema,
        body: UpdateDailyReportSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateDailyReportSchema.parse(request.body);

      const result = await DailyReportService.updateDailyReport(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Report");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 6. Supervisor sign off on daily report
  fastify.post(
    "/:id/sign-off",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: dailyReportTags,
        summary: "Sign Off Daily Report",
        description:
          "Formally sign off on a daily construction report as a supervisor or manager.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await DailyReportService.signOffDailyReport(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Report");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 7. Delete daily report
  fastify.delete(
    "/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: dailyReportTags,
        summary: "Delete Daily Report",
        description: "Soft-delete an existing daily construction report.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DailyReportService.deleteDailyReport(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Report");
      }

      return sendNoContent(reply);
    },
  );

  // 8. Daily report calendar view
  fastify.get(
    "/projects/:projectId/calendar",
    {
      schema: {
        tags: dailyReportTags,
        summary: "Get Daily Report Calendar View",
        description:
          "Retrieve day-by-day report status rollups for a calendar month and year.",
        params: projectIdParamSchema,
        querystring: DailyReportCalendarQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? DailyReportCalendarQuerySchema.parse(rawQuery)
          : undefined;

      const result = await DailyReportService.getDailyReportCalendar(
        projectId,
        tenantId,
        query?.year,
        query?.month,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 9. Field intelligence rollup
  fastify.get(
    "/projects/:projectId/field-intelligence",
    {
      schema: {
        tags: dailyReportTags,
        summary: "Get Field Intelligence Rollup",
        description:
          "Aggregates daily reports, weather delays, safety incidents, and concrete pours for site intelligence.",
        params: projectIdParamSchema,
        querystring: FieldIntelligenceQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? FieldIntelligenceQuerySchema.parse(rawQuery)
          : undefined;

      const result = await DailyReportService.getProjectFieldIntelligenceRollup(
        projectId,
        tenantId,
        query?.startDate,
        query?.endDate,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 10. Generate executive summary
  fastify.post(
    "/projects/:projectId/executive-summary",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: dailyReportTags,
        summary: "Generate Field Executive Summary",
        description:
          "Synthesizes field intelligence data into an executive summary with risk flags and narrative highlights.",
        params: projectIdParamSchema,
        body: ExecutiveSummaryBodySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const rawBody = request.body as Record<string, unknown> | undefined;
      const body =
        rawBody && Object.keys(rawBody).length > 0
          ? ExecutiveSummaryBodySchema.parse(rawBody)
          : undefined;

      const result = await DailyReportService.generateExecutiveSummary(
        projectId,
        tenantId,
        body?.startDate,
        body?.endDate,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
