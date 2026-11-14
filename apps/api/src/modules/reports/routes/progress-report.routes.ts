import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  WeeklyProgressReportQuerySchema,
  MonthlyProgressReportQuerySchema,
} from "@pillar/shared";
import { generatePdfBuffer } from "@/common/integrations/pdf-generator.js";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as ProgressReportService from "@/modules/reports/services/progress-report.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendNotFound } from "@/common/utils/response.util.js";

const progressReportTags = ["Reports", "Progress Reports"];

const weeklyQueryParser = z.object({
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format, expected YYYY-MM-DD")
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const parts = val.split("-");
      const year = parseInt(parts[0] ?? "0", 10);
      const month = parseInt(parts[1] ?? "0", 10) - 1;
      const day = parseInt(parts[2] ?? "0", 10);
      const date = new Date(year, month, day);
      if (
        date.getFullYear() !== year ||
        date.getMonth() !== month ||
        date.getDate() !== day
      ) {
        throw new Error("Invalid date");
      }
      return date;
    }),
});

const monthlyQueryParser = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Invalid month format, expected YYYY-MM")
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const parts = val.split("-");
      const year = parseInt(parts[0] ?? "0", 10);
      const month = parseInt(parts[1] ?? "0", 10) - 1;
      const date = new Date(year, month, 1);
      if (date.getFullYear() !== year || date.getMonth() !== month) {
        throw new Error("Invalid month");
      }
      return date;
    }),
});

function getWeekRange(weekStart?: Date) {
  const start = weekStart ? new Date(weekStart) : new Date();
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(23, 59, 59, 999);

  return { start, end };
}

function getMonthRange(monthStart?: Date) {
  const now = new Date();
  const year = monthStart ? monthStart.getFullYear() : now.getFullYear();
  const month = monthStart ? monthStart.getMonth() : now.getMonth();

  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0, 23, 59, 59, 999);

  return { start, end };
}

export const progressReportRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // 1. Weekly Progress Report Metrics
  fastify.get(
    "/projects/:projectId/weekly",
    {
      schema: {
        tags: progressReportTags,
        summary: "Get Weekly Progress Report Metrics",
        description:
          "Calculates weekly schedule, financial, task, RFI, and safety rollups for a project.",
        params: projectIdParamSchema,
        querystring: WeeklyProgressReportQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const query = weeklyQueryParser.parse(request.query);
      const { start, end } = getWeekRange(query.weekStart);

      const result = await ProgressReportService.generateReport(
        projectId,
        tenantId,
        start,
        end,
        "weekly",
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 2. Monthly Progress Report Metrics
  fastify.get(
    "/projects/:projectId/monthly",
    {
      schema: {
        tags: progressReportTags,
        summary: "Get Monthly Progress Report Metrics",
        description:
          "Calculates monthly schedule, financial, task, RFI, and safety rollups for a project.",
        params: projectIdParamSchema,
        querystring: MonthlyProgressReportQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const query = monthlyQueryParser.parse(request.query);
      const { start, end } = getMonthRange(query.month);

      const result = await ProgressReportService.generateReport(
        projectId,
        tenantId,
        start,
        end,
        "monthly",
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  const generateProgressPdfBuffer = async (
    report: {
      project?: { name?: string | null };
      tasks: { completed: number; inProgress: number; blocked: number };
      expenses: { total: number };
      changeOrders: { totalValue: number };
      safety: { incidentCount: number };
    },
    title: string,
    periodStart: Date,
    periodEnd: Date,
  ) => {
    const docDefinition = {
      defaultStyle: { font: "Roboto", fontSize: 10 },
      content: [
        {
          text: title,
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
              text: `PERIOD: ${periodStart.toISOString().split("T")[0]} to ${periodEnd.toISOString().split("T")[0]}`,
            },
          ],
          margin: [0, 0, 0, 20],
        },

        {
          text: "1. SCHEDULE PROGRESS",
          style: "subheader",
          margin: [0, 0, 0, 10],
        },
        {
          text: `Tasks Completed: ${report.tasks.completed}`,
          margin: [0, 0, 0, 5],
        },
        {
          text: `Tasks In Progress: ${report.tasks.inProgress}`,
          margin: [0, 0, 0, 5],
        },
        {
          text: `Tasks Blocked: ${report.tasks.blocked}`,
          margin: [0, 0, 0, 20],
        },

        {
          text: "2. FINANCIAL SNAPSHOT",
          style: "subheader",
          margin: [0, 0, 0, 10],
        },
        {
          text: `Expenses Logged: $${report.expenses.total.toFixed(2)}`,
          margin: [0, 0, 0, 5],
        },
        {
          text: `Change Orders Amount: $${report.changeOrders.totalValue.toFixed(2)}`,
          margin: [0, 0, 0, 20],
        },

        {
          text: "3. ISSUES & DELAYS",
          style: "subheader",
          margin: [0, 0, 0, 10],
        },
        {
          text: `Safety Incidents: ${report.safety.incidentCount}`,
          margin: [0, 0, 0, 5],
        },
        { text: `Weather Delays (hours): N/A`, margin: [0, 0, 0, 20] },
      ],
      styles: {
        header: { fontSize: 18, bold: true },
        subheader: { fontSize: 14, bold: true, fillColor: "#eeeeee" },
      },
    };

    return generatePdfBuffer(
      docDefinition as unknown as Parameters<typeof generatePdfBuffer>[0],
    );
  };

  // 3. Weekly Progress Report PDF Download
  fastify.get(
    "/projects/:projectId/weekly/pdf",
    {
      schema: {
        tags: progressReportTags,
        summary: "Download Weekly Progress Report PDF",
        description:
          "Generates and streams a formatted Weekly Progress Report PDF.",
        params: projectIdParamSchema,
        querystring: WeeklyProgressReportQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const query = weeklyQueryParser.parse(request.query);
      const { start, end } = getWeekRange(query.weekStart);

      const result = await ProgressReportService.generateReport(
        projectId,
        tenantId,
        start,
        end,
        "weekly",
      );

      if (result.error === "NOT_FOUND" || !result.data) {
        return sendNotFound(reply, "Project");
      }

      const pdfBuffer = await generateProgressPdfBuffer(
        result.data,
        "WEEKLY PROGRESS REPORT",
        start,
        end,
      );

      reply.header("Content-Type", "application/pdf");
      reply.header(
        "Content-Disposition",
        `attachment; filename="Weekly_Progress_${start.toISOString().split("T")[0]}.pdf"`,
      );

      return reply.send(pdfBuffer);
    },
  );

  // 4. Monthly Progress Report PDF Download
  fastify.get(
    "/projects/:projectId/monthly/pdf",
    {
      schema: {
        tags: progressReportTags,
        summary: "Download Monthly Progress Report PDF",
        description:
          "Generates and streams a formatted Monthly Progress Report PDF.",
        params: projectIdParamSchema,
        querystring: MonthlyProgressReportQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const query = monthlyQueryParser.parse(request.query);
      const { start, end } = getMonthRange(query.month);

      const result = await ProgressReportService.generateReport(
        projectId,
        tenantId,
        start,
        end,
        "monthly",
      );

      if (result.error === "NOT_FOUND" || !result.data) {
        return sendNotFound(reply, "Project");
      }

      const pdfBuffer = await generateProgressPdfBuffer(
        result.data,
        "MONTHLY PROGRESS REPORT",
        start,
        end,
      );

      reply.header("Content-Type", "application/pdf");
      reply.header(
        "Content-Disposition",
        `attachment; filename="Monthly_Progress_${start.toISOString().split("T")[0]}.pdf"`,
      );

      return reply.send(pdfBuffer);
    },
  );
};
