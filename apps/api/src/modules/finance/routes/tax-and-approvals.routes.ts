import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Role,
  approvalActionBodySchema,
  approvalEntityTypeSchema,
  createApprovalMatrixSchema,
  createTaxProfileSchema,
  taxCalculationPreviewSchema,
  taxEntityTypeSchema,
  updateApprovalMatrixSchema,
  updateTaxProfileSchema,
  type ApprovalActionBodyPayload,
  type CreateApprovalMatrixPayload,
  type CreateTaxProfilePayload,
  type TaxCalculationPreviewPayload,
  type UpdateApprovalMatrixPayload,
  type UpdateTaxProfilePayload,
} from "@pillar/shared";
import {
  requireTenant,
  requireTenantId,
  requireUser,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import {
  sendBadRequest,
  sendConflict,
  sendCreated,
  sendForbidden,
  sendNoContent,
  sendNotFound,
  sendSuccess,
} from "@/common/utils/response.util.js";
import * as TaxAndApprovalsService from "@/modules/finance/services/tax-and-approvals.service.js";

const taxTags = ["Finance", "Tax Engine"];
const approvalTags = ["Finance", "Approval Matrices"];

const listTaxProfilesQuerySchema = z.object({
  includeInactive: z.coerce.boolean().optional(),
});

const entityTaxLinesQuerySchema = z.object({
  entityType: taxEntityTypeSchema,
  entityId: z.string().min(1),
});

const listApprovalMatricesQuerySchema = z.object({
  entityType: approvalEntityTypeSchema.optional(),
});

const listApprovalRequestsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
  entityType: approvalEntityTypeSchema.optional(),
  entityId: z.string().min(1).optional(),
});

export const taxAndApprovalsRoutes: FastifyPluginAsync = async (fastify) => {
  // ── Tax Profiles (GST / VAT / Sales Tax / TDS / Retainage Tax) ─────────────
  fastify.get(
    "/tax-profiles",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: taxTags,
        querystring: listTaxProfilesQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { includeInactive } = listTaxProfilesQuerySchema.parse(
        request.query ?? {},
      );
      const result = await TaxAndApprovalsService.listTaxProfiles(
        tenantId,
        includeInactive,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/tax-profiles",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: taxTags,
        body: createTaxProfileSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateTaxProfilePayload;

      const result = await TaxAndApprovalsService.createTaxProfile(
        tenantId,
        userId,
        body,
      );
      if ("error" in result) {
        return sendConflict(
          reply,
          "DUPLICATE_TAX_CODE",
          result.message ?? "Tax profile code already exists.",
        );
      }
      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/tax-profiles/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: taxTags,
        params: idParamSchema,
        body: updateTaxProfileSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpdateTaxProfilePayload;

      const result = await TaxAndApprovalsService.updateTaxProfile(
        id,
        tenantId,
        userId,
        body,
      );
      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Tax Profile");
        }
        return sendConflict(
          reply,
          "DUPLICATE_TAX_CODE",
          result.message ?? "Duplicate tax profile code.",
        );
      }
      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/tax-profiles/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: taxTags,
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const result = await TaxAndApprovalsService.deleteTaxProfile(
        id,
        tenantId,
        userId,
      );
      if ("error" in result) {
        return sendNotFound(reply, "Tax Profile");
      }
      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/tax-profiles/preview",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: taxTags,
        body: taxCalculationPreviewSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = request.body as TaxCalculationPreviewPayload;
      const result = await TaxAndApprovalsService.previewTaxCalculation(
        tenantId,
        body,
      );
      if ("error" in result) {
        return sendNotFound(reply, "Tax Profile");
      }
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/tax-lines",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: taxTags,
        querystring: entityTaxLinesQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { entityType, entityId } = entityTaxLinesQuerySchema.parse(
        request.query ?? {},
      );
      const result = await TaxAndApprovalsService.listEntityTaxLines(
        tenantId,
        entityType,
        entityId,
      );
      return sendSuccess(reply, result.data);
    },
  );

  // ── Approval Matrices & Sequential Multi-Tier Sign-Off Queue ───────────────
  fastify.get(
    "/approval-matrices",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: approvalTags,
        querystring: listApprovalMatricesQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { entityType } = listApprovalMatricesQuerySchema.parse(
        request.query ?? {},
      );
      const result = await TaxAndApprovalsService.listApprovalMatrices(
        tenantId,
        entityType,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/approval-matrices",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: approvalTags,
        body: createApprovalMatrixSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateApprovalMatrixPayload;
      const result = await TaxAndApprovalsService.createApprovalMatrix(
        tenantId,
        userId,
        body,
      );
      if ("error" in result) {
        return sendNotFound(reply, "Legal Entity");
      }
      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/approval-matrices/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: approvalTags,
        params: idParamSchema,
        body: updateApprovalMatrixSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpdateApprovalMatrixPayload;
      const result = await TaxAndApprovalsService.updateApprovalMatrix(
        id,
        tenantId,
        userId,
        body,
      );
      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Approval Matrix");
        }
        return sendBadRequest(
          reply,
          "INVALID_RANGE",
          result.message ?? "Invalid amount range",
        );
      }
      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/approval-matrices/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: approvalTags,
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const result = await TaxAndApprovalsService.deleteApprovalMatrix(
        id,
        tenantId,
        userId,
      );
      if ("error" in result) {
        return sendNotFound(reply, "Approval Matrix");
      }
      return sendNoContent(reply);
    },
  );

  fastify.get(
    "/approvals",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: approvalTags,
        querystring: listApprovalRequestsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = listApprovalRequestsQuerySchema.parse(request.query ?? {});
      const result = await TaxAndApprovalsService.listApprovalRequests(
        tenantId,
        query,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/approvals/:id/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: approvalTags,
        params: idParamSchema,
        body: approvalActionBodySchema.optional(),
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = (request.body ?? {}) as ApprovalActionBodyPayload;

      const result = await TaxAndApprovalsService.approveApprovalRequest(
        id,
        tenantId,
        userId,
        request.userRole,
        body.comments,
      );

      if (result && "error" in result && result.error) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Approval Request");
        }
        if (
          result.error === "SOD_VIOLATION" ||
          result.error === "APPROVAL_ROLE_REQUIRED"
        ) {
          return sendForbidden(
            reply,
            result.error,
            result.message ?? "Insufficient approval authorization",
          );
        }
        if (
          result.error === "CONFLICT" ||
          result.error === "CLOSED_PERIOD" ||
          result.error === "INVALID_STATE"
        ) {
          return sendConflict(
            reply,
            result.error,
            result.message ?? "Approval conflict",
          );
        }
        return sendBadRequest(
          reply,
          result.error,
          "message" in result && result.message
            ? result.message
            : "Failed to approve request",
        );
      }

      return sendSuccess(reply, "data" in result ? result.data : result);
    },
  );

  fastify.post(
    "/approvals/:id/reject",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: approvalTags,
        params: idParamSchema,
        body: approvalActionBodySchema.optional(),
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = (request.body ?? {}) as ApprovalActionBodyPayload;

      const result = await TaxAndApprovalsService.rejectApprovalRequest(
        id,
        tenantId,
        userId,
        request.userRole,
        body.comments,
      );

      if (result && "error" in result && result.error) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Approval Request");
        }
        if (result.error === "APPROVAL_ROLE_REQUIRED") {
          return sendForbidden(
            reply,
            result.error,
            result.message ?? "Insufficient approval authorization",
          );
        }
        if (result.error === "INVALID_STATE" || result.error === "CONFLICT") {
          return sendConflict(
            reply,
            result.error,
            "message" in result && result.message
              ? result.message
              : "Approval request cannot be rejected in this state",
          );
        }
        return sendBadRequest(
          reply,
          result.error,
          "message" in result && result.message
            ? result.message
            : "Failed to reject request",
        );
      }

      return sendSuccess(reply, "data" in result ? result.data : result);
    },
  );
};
