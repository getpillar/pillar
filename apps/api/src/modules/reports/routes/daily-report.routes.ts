import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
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
  sendBadRequest,
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";

const createReportSchema = z.object({
  projectId: z.string().uuid(),
  reportDate: z.string().refine((s) => !isNaN(Date.parse(s)), {
    message: "reportDate must be a valid ISO date string",
  }),
  weather: z.string().optional(),
  temperature: z.number().optional(),
  humidity: z.number().optional(),
  workSummary: z.string().optional(),
  issues: z.string().optional(),
  safetyNotes: z.string().optional(),
  workersCount: z.number().int().min(0).optional(),
  equipmentUsed: z.string().optional(),
  materialsUsed: z.string().optional(),
});

const updateReportSchema = createReportSchema
  .partial()
  .omit({ projectId: true, reportDate: true });

export const dailyReportRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const {
        startDate,
        endDate,
        page: rawPage = "1",
        limit: rawLimit = "20",
      } = request.query as Record<string, string>;

      const parsedPage = Number(rawPage);
      const parsedLimit = Number(rawLimit);

      if (!Number.isFinite(parsedPage) || !Number.isFinite(parsedLimit)) {
        return sendBadRequest(
          reply,
          "INVALID_PARAMS",
          "page and limit must be valid numbers",
        );
      }

      if (
        (startDate && isNaN(Date.parse(startDate))) ||
        (endDate && isNaN(Date.parse(endDate)))
      ) {
        return sendBadRequest(
          reply,
          "INVALID_PARAMS",
          "startDate and endDate must be valid ISO date strings",
        );
      }

      const result = await DailyReportService.getDailyReports({
        projectId,
        tenantId,
        startDate,
        endDate,
        page: parsedPage,
        limit: parsedLimit,
      });

      return sendSuccess(reply, result.data || result);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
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

  fastify.get(
    "/:id/pdf",
    { preHandler: [requireTenant] },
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

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createReportSchema.parse(request.body);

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

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateReportSchema.parse(request.body);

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

  fastify.post(
    "/:id/sign-off",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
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

      if (result.error === "FORBIDDEN") {
        return sendBadRequest(
          reply,
          "FORBIDDEN",
          "Only owners, admins, and managers can sign off reports",
        );
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Report");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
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

  fastify.get(
    "/projects/:projectId/calendar",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { year, month } = request.query as {
        year?: string;
        month?: string;
      };

      const result = await DailyReportService.getDailyReportCalendar(
        projectId,
        tenantId,
        year,
        month,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/field-intelligence",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { startDate, endDate } = request.query as {
        startDate?: string;
        endDate?: string;
      };

      const result = await DailyReportService.getProjectFieldIntelligenceRollup(
        projectId,
        tenantId,
        startDate,
        endDate,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/executive-summary",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { startDate, endDate } = (request.body || {}) as {
        startDate?: string;
        endDate?: string;
      };

      const result = await DailyReportService.generateExecutiveSummary(
        projectId,
        tenantId,
        startDate,
        endDate,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
