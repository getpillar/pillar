import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import * as SubcontractorService from "../services/subcontractor.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const createSubcontractorSchema = z.object({
  companyName: z.string().min(1),
  contactName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  trade: z.string().optional(),
  licenseNumber: z.string().optional(),
  licenseExpiry: z.string().optional(),
  insuranceNumber: z.string().optional(),
  insuranceExpiry: z.string().optional(),
  notes: z.string().optional(),
});

const updateSubcontractorSchema = createSubcontractorSchema.partial().extend({
  rating: z.number().min(0).max(5).optional(),
  isActive: z.boolean().optional(),
  w9Url: z.string().url().optional(),
  insuranceCertUrl: z.string().url().optional(),
});

export const subcontractorRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const {
      trade,
      search,
      active,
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

    const page = Math.max(Math.floor(parsedPage), 1);
    const limit = Math.min(Math.max(Math.floor(parsedLimit), 1), 100);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const cacheKey = fastify.cache.generateListCacheKey("subcontractors", tenantId, { trade, search, active, page, limit });
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, ...cached });
    }

    const result = await SubcontractorService.getSubcontractors(tenantId, {
      trade,
      search,
      active,
      page,
      limit,
    });

    await fastify.cache.set(cacheKey, result, 60);

    return reply.send({ success: true, ...result });
  });

  fastify.get("/trades/list", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubcontractorService.getTradesList(tenantId);

    return reply.send({ success: true, ...result });
  });

  fastify.get("/compliance/expiring", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubcontractorService.getExpiringCompliance(tenantId);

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

    const result = await SubcontractorService.getSubcontractorById(
      id,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Subcontractor not found" },
      });
    }

    return reply.send({ success: true, ...result });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createSubcontractorSchema.parse(request.body);

    const result = await SubcontractorService.createSubcontractor({
      ...body,
      tenantId,
    });

    await fastify.cache.invalidateByPattern(`subcontractors:${tenantId}:list:*`);

    return reply.status(201).send({ success: true, ...result });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateSubcontractorSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubcontractorService.updateSubcontractor(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Subcontractor not found" },
      });
    }

    await fastify.cache.invalidateByPattern(`subcontractors:${tenantId}:list:*`);

    return reply.send({ success: true, ...result });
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

    const result = await SubcontractorService.deleteSubcontractor(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Subcontractor not found" },
      });
    }

    await fastify.cache.invalidateByPattern(`subcontractors:${tenantId}:list:*`);

    return reply.status(204).send();
  });

  fastify.post("/:id/portal-access", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubcontractorService.enablePortalAccess(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Subcontractor not found" },
      });
    }

    await fastify.cache.invalidateByPattern(`subcontractors:${tenantId}:list:*`);

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete("/:id/portal-access", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubcontractorService.disablePortalAccess(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Subcontractor not found" },
      });
    }

    await fastify.cache.invalidateByPattern(`subcontractors:${tenantId}:list:*`);

    return reply.send({ success: true, data: result.data });
  });
};
