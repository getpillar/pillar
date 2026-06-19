import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { createVendorPerformanceLogSchema } from "@pillar/shared";
import * as VendorRiskService from "../services/vendor-risk.service.js";

export const vendorRiskRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/leaderboard", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await VendorRiskService.getLeaderboard(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/vendors/:vendorId/profile", async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await VendorRiskService.getVendorProfile(vendorId, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/vendors/:vendorId/logs", async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    const tenantId = request.tenantId;

    const schema = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      category: z.string().optional(),
    });

    const query = schema.parse(request.query);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await VendorRiskService.getVendorLogs(
      vendorId,
      tenantId,
      query,
    );

    return reply.send({ success: true, ...result });
  });

  fastify.post("/vendors/:vendorId/logs", async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = createVendorPerformanceLogSchema.parse(request.body);

    const result = await VendorRiskService.createVendorLog({
      ...body,
      vendorId,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/vendors/:vendorId/recalculate", async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await VendorRiskService.recalculateVendorScore(
      vendorId,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/concentration/:projectId", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await VendorRiskService.getProjectConcentrationRisk(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });
};
