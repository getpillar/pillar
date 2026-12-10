import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Permission,
  CreatePaymentApplicationSchema,
  UpdatePaymentApplicationStatusSchema,
  PayPaymentApplicationSchema,
} from "@pillar/shared";
import { requirePermissions } from "@/plugins/rbac.plugin.js";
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
  sendForbidden,
} from "@/common/utils/response.util.js";
import {
  paginationQuerySchema,
  projectIdParamSchema,
  idParamSchema,
} from "@/common/schemas/common.schema.js";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service.js";

export const seedNextPaymentApplicationQuerySchema = z.object({
  subcontractorId: z.string().uuid("Invalid subcontractor ID").optional(),
});

const paymentAppTags = ["Finance", "Payment Applications"];

export const paymentApplicationRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List payment applications for a project
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: paymentAppTags,
        summary: "List payment applications for a project",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = request.query as
        | { page?: number; limit?: number }
        | undefined;
      const tenantId = requireTenantId(request);

      const result = await PaymentApplicationService.getPaymentApplications(
        projectId,
        tenantId,
        query,
      );

      reply.header("X-Total-Count", String(result.pagination.total));
      reply.header("X-Page", String(result.pagination.page));
      reply.header("X-Limit", String(result.pagination.limit));
      reply.header("X-Total-Pages", String(result.pagination.totalPages));

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  // 1b. Seed next payment application for a project (carrying forward previous amounts)
  fastify.get(
    "/projects/:projectId/next",
    {
      preHandler: [requireTenant],
      schema: {
        tags: paymentAppTags,
        summary: "Seed next payment application for a project",
        params: projectIdParamSchema,
        querystring: seedNextPaymentApplicationQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const { subcontractorId } = seedNextPaymentApplicationQuerySchema.parse(
        request.query || {},
      );
      const tenantId = requireTenantId(request);

      const result = await PaymentApplicationService.seedNextPaymentApplication(
        projectId,
        tenantId,
        subcontractorId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  // 2. Get a single payment application with line items
  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: paymentAppTags,
        summary: "Get payment application by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PaymentApplicationService.getPaymentApplicationById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Payment application");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 3. Create a payment application
  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_PAYMENTS]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: paymentAppTags,
        summary: "Create a payment application",
        body: CreatePaymentApplicationSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const data = CreatePaymentApplicationSchema.parse(request.body);

      const result = await PaymentApplicationService.createPaymentApplication(
        tenantId,
        data,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }
      if (result.error === "SUBCONTRACTOR_NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendCreated(reply, result.data);
    },
  );

  // 4. Update status
  fastify.put(
    "/:id/status",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_PAYMENTS]),
      ],
      schema: {
        tags: paymentAppTags,
        summary: "Update payment application status",
        params: idParamSchema,
        body: UpdatePaymentApplicationStatusSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const parsedBody = UpdatePaymentApplicationStatusSchema.parse(
        request.body,
      );

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          id,
          tenantId,
          parsedBody.status,
          userId,
          parsedBody,
          request.userRole,
        );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Payment application");
      }

      if (result.error === "SUBCONTRACTOR_NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      if (
        result.error === "SOD_VIOLATION" ||
        result.error === "APPROVAL_ROLE_REQUIRED"
      ) {
        return sendForbidden(
          reply,
          result.error,
          result.message || "Insufficient approval authorization",
        );
      }

      if (result.error) {
        return sendBadRequest(
          reply,
          result.error,
          result.message || "Failed to update payment application status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Record Payment Disbursement
  fastify.post(
    "/:id/pay",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_PAYMENTS]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: paymentAppTags,
        summary:
          "Record payment disbursement for an approved payment application",
        params: idParamSchema,
        body: PayPaymentApplicationSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = PayPaymentApplicationSchema.parse(request.body);

      const result = await PaymentApplicationService.payPaymentApplication(
        id,
        tenantId,
        body,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Payment application");
      }

      if (result.error === "SUBCONTRACTOR_NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      if (result.error) {
        return sendBadRequest(
          reply,
          result.error,
          result.message || "Failed to record payment disbursement",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 5. Generate PDF
  fastify.get(
    "/:id/pdf",
    {
      preHandler: [requireTenant],
      schema: {
        tags: paymentAppTags,
        summary: "Generate and download payment application PDF",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result =
        await PaymentApplicationService.generatePaymentApplicationPdf(
          id,
          tenantId,
        );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Payment application");
      }

      reply.header("Content-Type", "application/pdf");
      reply.header(
        "Content-Disposition",
        `attachment; filename="${result.data.filename}"`,
      );

      return reply.send(result.data.pdfDoc);
    },
  );
};
