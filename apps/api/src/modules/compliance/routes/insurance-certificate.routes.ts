import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
  successResponseSchema,
  paginatedResponseSchema,
} from "@/common/schemas/common.schema.js";
import * as InsuranceCertificateService from "@/modules/compliance/services/insurance-certificate.service.js";
import {
  createCertificateSchema,
  updateCertificateSchema,
  subcontractorIdParamSchema,
  listInsuranceCertificatesQuerySchema,
} from "@/modules/compliance/schemas/insurance-certificate.schema.js";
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

export const insuranceCertificateRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Insurance Certificates"],
        querystring: listInsuranceCertificatesQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = listInsuranceCertificatesQuerySchema.parse(
        request.query ?? {},
      );

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await InsuranceCertificateService.getInsuranceCertificates(
            tenantId,
            query,
          )
        : await InsuranceCertificateService.getInsuranceCertificates(
            tenantId,
            query,
            { userId: request.userId, userRole: request.userRole },
          );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Insurance Certificates"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
    const query = paginationQuerySchema.parse(request.query ?? {});

    const result =
      await InsuranceCertificateService.getProjectInsuranceCertificates(
        projectId,
        tenantId,
        query,
      );

    return reply.status(200).send({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  };

  const projectCertificatesSchema = {
    tags: ["Insurance Certificates"],
    params: projectIdParamSchema,
    querystring: paginationQuerySchema,
    response: {
      200: paginatedResponseSchema(),
    },
  };

  fastify.get(
    "/project/:projectId",
    { preHandler: [requireTenant], schema: projectCertificatesSchema },
    handleGetProjectCertificates,
  );
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant], schema: projectCertificatesSchema },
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
    const query = paginationQuerySchema.parse(request.query ?? {});

    const result =
      await InsuranceCertificateService.getSubcontractorInsuranceCertificates(
        subcontractorId,
        tenantId,
        query,
      );

    return reply.status(200).send({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  };

  const subcontractorCertificatesSchema = {
    tags: ["Insurance Certificates"],
    params: subcontractorIdParamSchema,
    querystring: paginationQuerySchema,
    response: {
      200: paginatedResponseSchema(),
    },
  };

  fastify.get(
    "/subcontractor/:subcontractorId",
    { preHandler: [requireTenant], schema: subcontractorCertificatesSchema },
    handleGetSubcontractorCertificates,
  );
  fastify.get(
    "/subcontractors/:subcontractorId",
    { preHandler: [requireTenant], schema: subcontractorCertificatesSchema },
    handleGetSubcontractorCertificates,
  );

  fastify.get(
    "/expiring",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Insurance Certificates"],
        querystring: paginationQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = paginationQuerySchema.parse(request.query ?? {});

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await InsuranceCertificateService.getExpiringInsuranceCertificates(
            tenantId,
            query,
          )
        : await InsuranceCertificateService.getExpiringInsuranceCertificates(
            tenantId,
            query,
            { userId: request.userId, userRole: request.userRole },
          );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Insurance Certificates"],
        body: createCertificateSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createCertificateSchema.parse(request.body);

      const result =
        await InsuranceCertificateService.createInsuranceCertificate({
          ...body,
          tenantId,
          userId,
        });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Insurance certificate");
      }

      request.log.info(
        {
          tenantId,
          userId,
          certificateId: result.data.id,
          subcontractorId: body.subcontractorId,
        },
        "[InsuranceCertificates] Insurance certificate created",
      );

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
      schema: {
        tags: ["Insurance Certificates"],
        params: idParamSchema,
        body: updateCertificateSchema,
        response: {
          200: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, certificateId: id },
        "[InsuranceCertificates] Insurance certificate updated",
      );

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
      schema: {
        tags: ["Insurance Certificates"],
        params: idParamSchema,
      },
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

      request.log.info(
        { tenantId, certificateId: id },
        "[InsuranceCertificates] Insurance certificate deleted",
      );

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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Insurance Certificates"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, certificateId: id },
        "[InsuranceCertificates] Renewal requested for insurance certificate",
      );

      return sendSuccess(reply, result.data);
    },
  );
};
