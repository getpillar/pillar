import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../common/schemas/common.schema.js";
import { ErpSyncEngine } from "./erp-sync-engine.js";

const createConnectionSchema = z.object({
  provider: z.enum(["quickbooks_online", "sage_300", "procore", "xero", "custom"]),
  displayName: z.string().min(1),
});

export const erpConnectionRoutes: FastifyPluginAsync = async (fastify) => {
  const engine = new ErpSyncEngine(fastify.prisma);

  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const connections = await fastify.prisma.erpConnection.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" }
    });

    return reply.send({ success: true, data: connections });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(400).send({ success: false, error: { message: "Tenant required" } });
    }

    const body = createConnectionSchema.parse(request.body);

    const existing = await fastify.prisma.erpConnection.findFirst({
      where: { tenantId, provider: body.provider }
    });

    if (existing) {
      return reply.status(409).send({ success: false, error: { message: "Provider already connected" } });
    }

    const connection = await fastify.prisma.erpConnection.create({
      data: {
        tenantId,
        provider: body.provider,
        displayName: body.displayName,
        status: "disconnected",
        connectedBy: request.userId
      }
    });

    return reply.status(201).send({ success: true, data: connection });
  });

  fastify.get("/:id", async (request, reply) => {
    const tenantId = request.tenantId;
    const { id } = idParamSchema.parse(request.params);

    const connection = await fastify.prisma.erpConnection.findFirst({
      where: { id, tenantId },
      include: {
        syncLogs: {
          take: 10,
          orderBy: { startedAt: "desc" }
        }
      }
    });

    if (!connection) {
      return reply.status(404).send({ success: false, error: { message: "Connection not found" } });
    }

    return reply.send({ success: true, data: connection });
  });

  fastify.delete("/:id", async (request, reply) => {
    const tenantId = request.tenantId;
    const { id } = idParamSchema.parse(request.params);

    const result = await fastify.prisma.erpConnection.deleteMany({
      where: { id, tenantId }
    });

    if (result.count === 0) {
      return reply.status(404).send({ success: false, error: { message: "Connection not found" } });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/sync", async (request, reply) => {
    const tenantId = request.tenantId;
    const { id } = idParamSchema.parse(request.params);

    const connection = await fastify.prisma.erpConnection.findFirst({
      where: { id, tenantId }
    });

    if (!connection) {
      return reply.status(404).send({ success: false, error: { message: "Connection not found" } });
    }

    try {
      await engine.syncConnection(id);
      return reply.send({ success: true, message: "Sync completed successfully" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Sync failed";
      return reply.status(500).send({ success: false, error: { message: msg } });
    }
  });
};
