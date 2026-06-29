import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import PdfPrinter from "pdfmake";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as DailyReportService from "../services/daily-report.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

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
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const {
      startDate,
      endDate,
      page: rawPage = "1",
      limit: rawLimit = "20",
    } = request.query as Record<string, string>;

    const parsedPage = Number(rawPage);
    const parsedLimit = Number(rawLimit);

    if (!Number.isFinite(parsedPage) || !Number.isFinite(parsedLimit)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_PARAMS",
          message: "page and limit must be valid numbers",
        },
      });
    }

    if (
      (startDate && isNaN(Date.parse(startDate))) ||
      (endDate && isNaN(Date.parse(endDate)))
    ) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_PARAMS",
          message: "startDate and endDate must be valid ISO date strings",
        },
      });
    }

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await DailyReportService.getDailyReports({
      projectId,
      tenantId,
      startDate,
      endDate,
      page: parsedPage,
      limit: parsedLimit,
    });

    return reply.send({ success: true, ...result });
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

    const result = await DailyReportService.getDailyReportById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Report not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id/pdf", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await DailyReportService.getDailyReportById(id, tenantId);

    if (result.error === "NOT_FOUND" || !result.data) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Report not found" },
      });
    }

    const report = result.data;
    
    const fonts = {
      Helvetica: {
        normal: "Helvetica",
        bold: "Helvetica-Bold",
        italics: "Helvetica-Oblique",
        bolditalics: "Helvetica-BoldOblique"
      }
    };
    const printer = new (PdfPrinter as any)(fonts);

    const docDefinition: any = {
      defaultStyle: { font: "Helvetica", fontSize: 10 },
      content: [
        { text: "DAILY CONSTRUCTION REPORT", style: "header", alignment: "center", margin: [0, 0, 0, 20] },
        {
          columns: [
            { width: "50%", text: `PROJECT: ${report.project?.name || "Unknown"}` },
            { width: "50%", text: `DATE: ${report.reportDate.toISOString().split("T")[0]}` },
          ],
          margin: [0, 0, 0, 10]
        },
        {
          columns: [
            { width: "50%", text: `PREPARED BY: ${report.author?.name || "Unknown"}` },
            { width: "50%", text: `STATUS: ${report.supervisorSignOff ? "Signed Off" : "Draft"}` },
          ],
          margin: [0, 0, 0, 20]
        },
        { text: "WEATHER & SITE CONDITIONS", style: "subheader", margin: [0, 0, 0, 10] },
        {
          table: {
            widths: ["*", "*", "*"],
            body: [
              [
                { text: "Weather", bold: true },
                { text: "Temperature", bold: true },
                { text: "Humidity", bold: true }
              ],
              [
                report.weather || "N/A",
                report.temperature !== null ? `${report.temperature}°F` : "N/A",
                report.humidity !== null ? `${report.humidity}%` : "N/A"
              ]
            ]
          },
          margin: [0, 0, 0, 20]
        },
        { text: "WORK SUMMARY", style: "subheader", margin: [0, 0, 0, 10] },
        { text: report.workSummary || "No work summary provided.", margin: [0, 0, 0, 20] },
        { text: "ISSUES & OBSERVATIONS", style: "subheader", margin: [0, 0, 0, 10] },
        { text: report.issues || "No issues reported.", margin: [0, 0, 0, 20] },
        { text: "SAFETY NOTES", style: "subheader", margin: [0, 0, 0, 10] },
        { text: report.safetyNotes || "No safety notes.", margin: [0, 0, 0, 20] },
        { text: "RESOURCES", style: "subheader", margin: [0, 0, 0, 10] },
        {
          table: {
            widths: ["*", "*"],
            body: [
              [{ text: "Total Workers", bold: true }, report.workersCount?.toString() || "0"],
              [{ text: "Equipment Used", bold: true }, report.equipmentUsed || "None"],
              [{ text: "Materials Used", bold: true }, report.materialsUsed || "None"]
            ]
          },
          margin: [0, 0, 0, 20]
        }
      ],
      styles: {
        header: { fontSize: 18, bold: true },
        subheader: { fontSize: 14, bold: true, fillColor: "#eeeeee" }
      }
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    
    reply.header("Content-Type", "application/pdf");
    reply.header("Content-Disposition", `attachment; filename="Daily_Report_${report.reportDate.toISOString().split("T")[0]}.pdf"`);
    
    return reply.send(pdfDoc);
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

    const body = createReportSchema.parse(request.body);

    const result = await DailyReportService.createDailyReport({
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

    if (result.error === "DUPLICATE") {
      return reply.status(409).send({
        success: false,
        error: {
          code: "DUPLICATE",
          message: "Report already exists for this date",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateReportSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await DailyReportService.updateDailyReport(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Report not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/sign-off", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await DailyReportService.signOffDailyReport(
      id,
      tenantId,
      userId,
    );

    if (result.error === "FORBIDDEN") {
      return reply.status(403).send({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Only owners, admins, and managers can sign off reports",
        },
      });
    }

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Report not found or already signed off",
        },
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

    const result = await DailyReportService.deleteDailyReport(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Report not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.get("/projects/:projectId/calendar", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { year, month } = request.query as { year?: string; month?: string };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await DailyReportService.getDailyReportCalendar(
      projectId,
      tenantId,
      year,
      month,
    );

    return reply.send({ success: true, data: result.data });
  });
};
