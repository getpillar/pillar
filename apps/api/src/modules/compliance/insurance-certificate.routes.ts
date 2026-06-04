import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";

const certificateTypeEnum = z.enum([
  "general_liability",
  "workers_comp",
  "auto_liability",
  "umbrella",
  "professional_liability",
  "builders_risk",
  "pollution",
  "other",
]);

const createCertificateSchema = z.object({
  subcontractorId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  certificateType: certificateTypeEnum,
  policyNumber: z.string().min(1),
  insurer: z.string().min(1),
  agentName: z.string().optional(),
  agentPhone: z.string().optional(),
  agentEmail: z.string().email().optional(),
  coverageAmount: z.number().optional(),
  aggregateLimit: z.number().optional(),
  deductible: z.number().optional(),
  effectiveDate: z.string(),
  expirationDate: z.string(),
  holderName: z.string().optional(),
  additionalInsured: z.boolean().optional(),
  certificateUrl: z.string().url().optional(),
  fileName: z.string().optional(),
  reminderDays: z.number().int().min(1).max(365).optional(),
  notes: z.string().optional(),
});

const updateCertificateSchema = createCertificateSchema
  .partial()
  .omit({ subcontractorId: true })
  .extend({
    status: z
      .enum(["active", "expiring_soon", "expired", "renewed", "cancelled"])
      .optional(),
  });

const subcontractorIdParamSchema = z.object({
  subcontractorId: z.string().uuid("Invalid subcontractor ID"),
});

/**
 * Enriches insurance certificate records with computed expiry fields.
 */
function enrichCertificate(cert: Record<string, unknown>) {
  const now = new Date();
  const expirationDate = cert.expirationDate as Date;
  const reminderDays = (cert.reminderDays as number) || 30;

  const daysToExpiry = expirationDate
    ? Math.ceil(
        (expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      )
    : null;

  return {
    ...cert,
    daysToExpiry,
    isExpired: expirationDate && expirationDate < now,
    isExpiringSoon:
      daysToExpiry !== null && daysToExpiry <= reminderDays && daysToExpiry > 0,
  };
}

export const insuranceCertificateRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  // List all COIs with filters (tenant-scoped)
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const { status, certificateType, search } = request.query as Record<
      string,
      string
    >;

    const where: Record<string, unknown> = { tenantId };
    if (status) where.status = status;
    if (certificateType) where.certificateType = certificateType;
    if (search) {
      where.OR = [
        {
          insurer: { contains: search, mode: "insensitive" as const },
        },
        {
          policyNumber: { contains: search, mode: "insensitive" as const },
        },
        {
          holderName: { contains: search, mode: "insensitive" as const },
        },
      ];
    }

    const certificates = await fastify.prisma.insuranceCertificate.findMany({
      where,
      include: {
        subcontractor: { select: { id: true, companyName: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: { expirationDate: "asc" },
    });

    return reply.send({
      success: true,
      data: certificates.map(enrichCertificate),
    });
  });

  // Get single COI
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const certificate = await fastify.prisma.insuranceCertificate.findFirst({
      where: { id, tenantId },
      include: {
        subcontractor: { select: { id: true, companyName: true } },
        project: { select: { id: true, name: true } },
      },
    });

    if (!certificate) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Insurance certificate not found",
        },
      });
    }

    return reply.send({ success: true, data: enrichCertificate(certificate) });
  });

  // List COIs for a specific project
  fastify.get("/project/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const certificates = await fastify.prisma.insuranceCertificate.findMany({
      where: { projectId, tenantId },
      include: {
        subcontractor: { select: { id: true, companyName: true } },
      },
      orderBy: { expirationDate: "asc" },
    });

    return reply.send({
      success: true,
      data: certificates.map(enrichCertificate),
    });
  });

  // List COIs for a specific subcontractor
  fastify.get(
    "/subcontractor/:subcontractorId",
    async (request, reply) => {
      const { subcontractorId } = subcontractorIdParamSchema.parse(
        request.params,
      );
      const tenantId = request.tenantId;

      const certificates = await fastify.prisma.insuranceCertificate.findMany({
        where: { subcontractorId, tenantId },
        include: {
          project: { select: { id: true, name: true } },
        },
        orderBy: { expirationDate: "asc" },
      });

      return reply.send({
        success: true,
        data: certificates.map(enrichCertificate),
      });
    },
  );

  // Dashboard: all expiring/expired across tenant
  fastify.get("/expiring", async (request, reply) => {
    const tenantId = request.tenantId;
    const now = new Date();
    const ninetyDaysFromNow = new Date(
      now.getTime() + 90 * 24 * 60 * 60 * 1000,
    );

    const expiring = await fastify.prisma.insuranceCertificate.findMany({
      where: {
        tenantId,
        status: { in: ["active", "expiring_soon"] },
        expirationDate: { lte: ninetyDaysFromNow },
      },
      include: {
        subcontractor: { select: { id: true, companyName: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: { expirationDate: "asc" },
    });

    return reply.send({
      success: true,
      data: expiring.map(enrichCertificate),
    });
  });

  // Create a new COI record
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createCertificateSchema.parse(request.body);

    // Verify subcontractor access
    const subcontractor = await fastify.prisma.subcontractor.findFirst({
      where: { id: body.subcontractorId, tenantId },
    });
    if (!subcontractor) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Subcontractor not found" },
      });
    }

    // Verify project access if specified
    if (body.projectId) {
      const project = await fastify.prisma.project.findFirst({
        where: { id: body.projectId, tenantId },
      });
      if (!project) {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Project not found" },
        });
      }
    }

    // Compute initial status based on dates
    const expirationDate = new Date(body.expirationDate);
    const now = new Date();
    const daysToExpiry = Math.ceil(
      (expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    const reminderDays = body.reminderDays || 30;

    let status = "active";
    if (daysToExpiry <= 0) status = "expired";
    else if (daysToExpiry <= reminderDays) status = "expiring_soon";

    const certificate = await fastify.prisma.insuranceCertificate.create({
      data: {
        ...body,
        tenantId,
        createdBy: request.userId,
        effectiveDate: new Date(body.effectiveDate),
        expirationDate,
        status,
      },
    });

    return reply.status(201).send({ success: true, data: certificate });
  });

  // Update COI
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateCertificateSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };

    // Handle date conversions
    if (body.effectiveDate)
      updateData.effectiveDate = new Date(body.effectiveDate);
    if (body.expirationDate)
      updateData.expirationDate = new Date(body.expirationDate);

    const result = await fastify.prisma.insuranceCertificate.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Insurance certificate not found",
        },
      });
    }

    const updated = await fastify.prisma.insuranceCertificate.findFirst({
      where: { id },
      include: {
        subcontractor: { select: { id: true, companyName: true } },
        project: { select: { id: true, name: true } },
      },
    });

    return reply.send({ success: true, data: enrichCertificate(updated!) });
  });

  // Delete COI
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.insuranceCertificate.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Insurance certificate not found",
        },
      });
    }

    return reply.status(204).send();
  });

  // Request renewal from subcontractor
  fastify.post("/:id/request-renewal", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.insuranceCertificate.updateMany({
      where: {
        id,
        tenantId,
        status: { in: ["active", "expiring_soon", "expired"] },
      },
      data: { renewalRequestedAt: new Date() },
    });

    if (result.count === 0) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Certificate not found or not eligible for renewal request",
        },
      });
    }

    const updated = await fastify.prisma.insuranceCertificate.findFirst({
      where: { id },
      include: {
        subcontractor: { select: { id: true, companyName: true } },
      },
    });

    return reply.send({ success: true, data: enrichCertificate(updated!) });
  });
};
