import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as InsuranceCertificateService from "../services/insurance-certificate.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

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

export const insuranceCertificateRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await InsuranceCertificateService.getInsuranceCertificates(
      tenantId,
      query,
    );

    return reply.send({
      success: true,
      data: result.data,
    });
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

    const result =
      await InsuranceCertificateService.getInsuranceCertificateById(
        id,
        tenantId,
      );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Insurance certificate not found",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/project/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result =
      await InsuranceCertificateService.getProjectInsuranceCertificates(
        projectId,
        tenantId,
      );

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.get("/subcontractor/:subcontractorId", async (request, reply) => {
    const { subcontractorId } = subcontractorIdParamSchema.parse(
      request.params,
    );
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result =
      await InsuranceCertificateService.getSubcontractorInsuranceCertificates(
        subcontractorId,
        tenantId,
      );

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.get("/expiring", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result =
      await InsuranceCertificateService.getExpiringInsuranceCertificates(
        tenantId,
      );

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createCertificateSchema.parse(request.body);

    const result = await InsuranceCertificateService.createInsuranceCertificate(
      {
        ...body,
        tenantId,
        userId: request.userId,
      },
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: result.message },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateCertificateSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await InsuranceCertificateService.updateInsuranceCertificate(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Insurance certificate not found",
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

    const result = await InsuranceCertificateService.deleteInsuranceCertificate(
      id,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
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

  fastify.post("/:id/request-renewal", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result =
      await InsuranceCertificateService.requestInsuranceCertificateRenewal(
        id,
        tenantId,
      );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Certificate not found or not eligible for renewal request",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
