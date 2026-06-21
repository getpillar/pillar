import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  CreateRetainageRecordSchema,
  RequestRetainageReleaseSchema,
} from "@pillar/shared";
import * as RetainageService from "../services/retainage.service.js";

export const retainageRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/project/:projectId", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await RetainageService.getProjectRetainageRecords(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/project/:projectId/summary", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const cacheKey = `tenant:${tenantId}:project:${projectId}:retainage_summary`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached, cached: true });
    }

    const result = await RetainageService.getProjectRetainageSummary(
      projectId,
      tenantId,
    );

    await fastify.cache.set(cacheKey, result.data, 60);

    return reply.send({ success: true, data: result.data, cached: false });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await RetainageService.getRetainageRecordById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Retainage record not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = CreateRetainageRecordSchema.parse(request.body);

    const result = await RetainageService.createRetainageRecord({
      ...body,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/releases", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = RequestRetainageReleaseSchema.parse(request.body);

    const result = await RetainageService.requestRetainageRelease(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Retainage record not found" },
      });
    }

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: "Release amount exceeds balance held",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/releases/:releaseId/approve", async (request, reply) => {
    const { releaseId } = request.params as { releaseId: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const result = await RetainageService.approveRetainageRelease(
      releaseId,
      tenantId,
      userId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Release not found" },
      });
    }

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: { code: "BAD_REQUEST", message: "Release is not pending" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/releases/:releaseId/mark-paid", async (request, reply) => {
    const { releaseId } = request.params as { releaseId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const schema = z.object({ checkNumber: z.string().optional() });
    const body = schema.parse(request.body);

    const result = await RetainageService.markRetainageReleasePaid(
      releaseId,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Release not found" },
      });
    }

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: "Release must be approved before marking as paid",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
