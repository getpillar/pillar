import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "../../../common/schemas/common.schema.js";
import * as ProgressReportService from "../services/progress-report.service.js";

const weeklyQuerySchema = z.object({
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format, expected YYYY-MM-DD")
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const parts = val.split("-");
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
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

const monthlyQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Invalid month format, expected YYYY-MM")
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const parts = val.split("-");
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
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
  fastify.get("/projects/:projectId/weekly", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const query = weeklyQuerySchema.parse(request.query);
    const { start, end } = getWeekRange(query.weekStart);

    const result = await ProgressReportService.generateReport(
      projectId,
      tenantId,
      start,
      end,
      "weekly",
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId/monthly", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const query = monthlyQuerySchema.parse(request.query);
    const { start, end } = getMonthRange(query.month);

    const result = await ProgressReportService.generateReport(
      projectId,
      tenantId,
      start,
      end,
      "monthly",
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
