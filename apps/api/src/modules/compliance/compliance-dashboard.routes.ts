import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../common/schemas/common.schema.js";
import { runComplianceScan } from "./compliance-scanner.js";

export const complianceDashboardRoutes: FastifyPluginAsync = async (fastify) => {
  
  // Unified compliance dashboard summary
  fastify.get("/dashboard", async (request, reply) => {
    const tenantId = request.tenantId;

    const alerts = await fastify.prisma.complianceAlert.findMany({
      where: { tenantId, status: { in: ["active", "acknowledged"] } },
    });

    const summary = {
      alertsBySeverity: {
        expired: 0,
        critical: 0,
        warning: 0,
        info: 0,
      },
      alertsByType: {} as Record<string, number>,
      totalActiveAlerts: alerts.length,
    };

    for (const alert of alerts) {
      // Group by severity
      if (alert.severity === "expired") summary.alertsBySeverity.expired++;
      else if (alert.severity === "critical") summary.alertsBySeverity.critical++;
      else if (alert.severity === "warning") summary.alertsBySeverity.warning++;
      else if (alert.severity === "info") summary.alertsBySeverity.info++;

      // Group by entity type
      summary.alertsByType[alert.entityType] = (summary.alertsByType[alert.entityType] || 0) + 1;
    }

    return reply.send({ success: true, data: summary });
  });

  // List alerts with optional filters
  fastify.get("/alerts", async (request, reply) => {
    const tenantId = request.tenantId;
    const { entityType, severity, status, projectId } = request.query as Record<string, string>;

    const where: Record<string, unknown> = { tenantId };
    
    if (entityType) where.entityType = entityType;
    if (severity) where.severity = severity;
    if (status) where.status = status;
    else where.status = { in: ["active", "acknowledged"] }; // Default
    if (projectId) where.projectId = projectId;

    const alerts = await fastify.prisma.complianceAlert.findMany({
      where,
      orderBy: [
        { daysUntilExpiry: "asc" },
      ],
    });

    return reply.send({ success: true, data: alerts });
  });

  // Acknowledge an alert
  fastify.post("/alerts/:id/acknowledge", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.complianceAlert.updateMany({
      where: { id, tenantId, status: "active" },
      data: {
        status: "acknowledged",
        acknowledgedBy: request.userId,
        acknowledgedAt: new Date(),
      },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Alert not found or not active" },
      });
    }

    const updated = await fastify.prisma.complianceAlert.findFirst({ where: { id } });
    return reply.send({ success: true, data: updated });
  });

  // Dismiss an alert
  fastify.post("/alerts/:id/dismiss", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.complianceAlert.updateMany({
      where: { id, tenantId },
      data: {
        status: "dismissed",
      },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Alert not found" },
      });
    }

    return reply.status(204).send();
  });

  // Manually trigger a scan
  fastify.post("/scan", async (request, reply) => {
    const tenantId = request.tenantId;
    
    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    try {
      const stats = await runComplianceScan(fastify.prisma, tenantId);
      return reply.send({ success: true, data: stats });
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to run scan" },
      });
    }
  });
};
