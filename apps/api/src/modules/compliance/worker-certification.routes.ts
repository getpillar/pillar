import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../common/schemas/common.schema.js";

const categoryEnum = z.enum([
  "osha",
  "crane",
  "welding",
  "electrical",
  "plumbing",
  "cdl",
  "first_aid",
  "forklift",
  "rigging",
  "scaffold",
  "confined_space",
  "hazmat",
  "other",
]);

const createCertSchema = z.object({
  workerId: z.string().uuid(),
  certName: z.string().min(1),
  certNumber: z.string().optional(),
  issuingBody: z.string().optional(),
  category: categoryEnum,
  issuedAt: z.string(),
  expiresAt: z.string().optional(),
  documentUrl: z.string().url().optional(),
  fileName: z.string().optional(),
  reminderDays: z.number().int().min(1).max(365).optional(),
  notes: z.string().optional(),
});

const updateCertSchema = createCertSchema
  .partial()
  .omit({ workerId: true })
  .extend({
    status: z
      .enum(["valid", "expiring_soon", "expired", "revoked", "pending_renewal"])
      .optional(),
  });

function enrichCert(cert: Record<string, unknown>) {
  const now = new Date();
  const expiresAt = cert.expiresAt as Date | null | undefined;
  const reminderDays = (cert.reminderDays as number) || 30;

  let daysToExpiry = null;
  if (expiresAt) {
    daysToExpiry = Math.ceil(
      (expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    );
  }

  return {
    ...cert,
    daysToExpiry,
  };
}

export const workerCertificationRoutes: FastifyPluginAsync = async (
  fastify
) => {
  // List certs for a worker
  fastify.get("/worker/:workerId", async (request, reply) => {
    const { workerId } = z.object({ workerId: z.string().uuid() }).parse(request.params);
    const tenantId = request.tenantId;

    const certs = await fastify.prisma.workerCertification.findMany({
      where: { workerId, tenantId },
      orderBy: { expiresAt: "asc" },
    });

    return reply.send({
      success: true,
      data: certs.map(enrichCert),
    });
  });

  // Get single cert
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const cert = await fastify.prisma.workerCertification.findFirst({
      where: { id, tenantId },
      include: {
        worker: {
          select: { id: true, firstName: true, lastName: true, role: true, trade: true },
        },
      },
    });

    if (!cert) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Certification not found" },
      });
    }

    return reply.send({ success: true, data: enrichCert(cert) });
  });

  // Get all expiring across tenant
  fastify.get("/expiring", async (request, reply) => {
    const tenantId = request.tenantId;
    const now = new Date();
    const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    const certs = await fastify.prisma.workerCertification.findMany({
      where: {
        tenantId,
        status: { in: ["valid", "expiring_soon", "pending_renewal"] },
        expiresAt: { lte: ninetyDaysFromNow },
      },
      include: {
        worker: {
          select: { id: true, firstName: true, lastName: true, role: true, trade: true },
        },
      },
      orderBy: { expiresAt: "asc" },
    });

    return reply.send({
      success: true,
      data: certs.map(enrichCert),
    });
  });

  // Create cert
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createCertSchema.parse(request.body);

    const worker = await fastify.prisma.worker.findFirst({
      where: { id: body.workerId, tenantId },
    });

    if (!worker) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    let status = "valid";
    if (body.expiresAt) {
      const expiresAt = new Date(body.expiresAt);
      const now = new Date();
      const daysToExpiry = Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const reminderDays = body.reminderDays || 30;

      if (daysToExpiry <= 0) status = "expired";
      else if (daysToExpiry <= reminderDays) status = "expiring_soon";
    }

    const cert = await fastify.prisma.workerCertification.create({
      data: {
        ...body,
        tenantId,
        issuedAt: new Date(body.issuedAt),
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        status,
        verifiedBy: request.userId,
        verifiedAt: new Date(),
      },
    });

    return reply.status(201).send({ success: true, data: cert });
  });

  // Update cert
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateCertSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };
    if (body.issuedAt) updateData.issuedAt = new Date(body.issuedAt);
    if (body.expiresAt) updateData.expiresAt = new Date(body.expiresAt);

    const result = await fastify.prisma.workerCertification.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Certification not found" },
      });
    }

    const updated = await fastify.prisma.workerCertification.findFirst({
      where: { id },
    });

    return reply.send({ success: true, data: enrichCert(updated!) });
  });

  // Delete cert
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.workerCertification.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Certification not found" },
      });
    }

    return reply.status(204).send();
  });
};
