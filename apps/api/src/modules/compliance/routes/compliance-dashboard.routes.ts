import type { FastifyPluginAsync } from "fastify";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import * as ComplianceDashboardService from "../services/compliance-dashboard.service.js";

export const complianceDashboardRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get("/dashboard", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ComplianceDashboardService.getDashboardSummary(
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/alerts", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ComplianceDashboardService.getAlerts(tenantId, query);

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/alerts/:id/acknowledge", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ComplianceDashboardService.acknowledgeAlert(
      id,
      tenantId,
      request.userId!,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Alert not found or not active" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/alerts/:id/dismiss", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ComplianceDashboardService.dismissAlert(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Alert not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/scan", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ComplianceDashboardService.triggerScan(tenantId);

    if (result.error === "SCAN_FAILED") {
      return reply.status(500).send({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to run scan" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
