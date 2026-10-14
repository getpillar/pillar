import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as InsuranceCertificateService from "@/modules/compliance/services/insurance-certificate.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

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

const listInsuranceCertificatesQuerySchema = z.object({
  status: z
    .enum(["active", "expiring_soon", "expired", "renewed", "cancelled"])
    .optional(),
  certificateType: certificateTypeEnum.optional(),
  search: z.string().optional(),
});

export const insuranceCertificateRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const query = listInsuranceCertificatesQuerySchema.parse(
      request.query ?? {},
    );

    const result = await InsuranceCertificateService.getInsuranceCertificates(
      tenantId,
      query,
    );

    return sendSuccess(reply, result.data);
  });

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result =
        await InsuranceCertificateService.getInsuranceCertificateById(
          id,
          tenantId,
        );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Insurance certificate");
      }

      return sendSuccess(reply, result.data);
    },
  );

  const handleGetProjectCertificates = async (
    request: import("fastify").FastifyRequest,
    reply: import("fastify").FastifyReply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);

    const result =
      await InsuranceCertificateService.getProjectInsuranceCertificates(
        projectId,
        tenantId,
      );

    return sendSuccess(reply, result.data);
  };

  fastify.get(
    "/project/:projectId",
    { preHandler: [requireTenant] },
    handleGetProjectCertificates,
  );
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    handleGetProjectCertificates,
  );

  const handleGetSubcontractorCertificates = async (
    request: import("fastify").FastifyRequest,
    reply: import("fastify").FastifyReply,
  ) => {
    const { subcontractorId } = subcontractorIdParamSchema.parse(
      request.params,
    );
    const tenantId = requireTenantId(request);

    const result =
      await InsuranceCertificateService.getSubcontractorInsuranceCertificates(
        subcontractorId,
        tenantId,
      );

    return sendSuccess(reply, result.data);
  };

  fastify.get(
    "/subcontractor/:subcontractorId",
    { preHandler: [requireTenant] },
    handleGetSubcontractorCertificates,
  );
  fastify.get(
    "/subcontractors/:subcontractorId",
    { preHandler: [requireTenant] },
    handleGetSubcontractorCertificates,
  );

  fastify.get(
    "/expiring",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result =
        await InsuranceCertificateService.getExpiringInsuranceCertificates(
          tenantId,
        );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = createCertificateSchema.parse(request.body);

      const result =
        await InsuranceCertificateService.createInsuranceCertificate({
          ...body,
          tenantId,
          userId: requireUserId(request),
        });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Insurance certificate");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateCertificateSchema.parse(request.body);

      const result =
        await InsuranceCertificateService.updateInsuranceCertificate(
          id,
          tenantId,
          body,
        );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Insurance certificate");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result =
        await InsuranceCertificateService.deleteInsuranceCertificate(
          id,
          tenantId,
        );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Insurance certificate");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/request-renewal",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result =
        await InsuranceCertificateService.requestInsuranceCertificateRenewal(
          id,
          tenantId,
        );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Certificate not found or not eligible for renewal request",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );
};
