import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Role,
  createLegalEntitySchema,
  updateLegalEntitySchema,
  createAccountingPeriodSchema,
  transitionAccountingPeriodSchema,
  upsertFxRateSchema,
  type CreateLegalEntityPayload,
  type UpdateLegalEntityPayload,
  type CreateAccountingPeriodPayload,
  type TransitionAccountingPeriodPayload,
  type UpsertFxRatePayload,
} from "@pillar/shared";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  sendSuccess,
  sendCreated,
  sendBadRequest,
  sendNotFound,
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";
import * as EnterpriseFinanceService from "@/modules/finance/services/enterprise-finance.service.js";

const enterpriseTags = ["Finance", "Enterprise Consolidation"];

const assignProjectEntitySchema = z.object({
  legalEntityId: z.string().uuid().nullable(),
});

const consolidationQuerySchema = z.object({
  rootEntityId: z.string().uuid().optional(),
  reportingCurrency: z.string().trim().length(3).optional(),
  asOfDate: z.string().optional(),
});

export const enterpriseFinanceRoutes: FastifyPluginAsync = async (fastify) => {
  // ── Legal Entities (SPV / Subsidiary Hierarchy) ────────────────────────────
  fastify.get(
    "/legal-entities",
    {
      preHandler: [requireTenant, requireUser],
      schema: { tags: enterpriseTags },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const result = await EnterpriseFinanceService.listLegalEntities(tenantId);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/legal-entities",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: enterpriseTags,
        body: createLegalEntitySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateLegalEntityPayload;

      const result = await EnterpriseFinanceService.createLegalEntity(
        tenantId,
        userId,
        body,
      );

      if ("error" in result) {
        if (result.error === "DUPLICATE_CODE") {
          return sendConflict(reply, "DUPLICATE_ENTITY_CODE", result.message);
        }
        return sendNotFound(reply, "Parent Legal Entity");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/legal-entities/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: enterpriseTags,
        params: idParamSchema,
        body: updateLegalEntitySchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpdateLegalEntityPayload;

      const result = await EnterpriseFinanceService.updateLegalEntity(
        id,
        tenantId,
        userId,
        body,
      );

      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Legal Entity");
        }
        if (result.error === "PARENT_NOT_FOUND") {
          return sendNotFound(reply, "Parent Legal Entity");
        }
        if (result.error === "HIERARCHY_CYCLE") {
          return sendBadRequest(
            reply,
            "HIERARCHY_CYCLE",
            result.message ?? "Cannot create hierarchy cycle.",
          );
        }
        return sendConflict(
          reply,
          "DUPLICATE_ENTITY_CODE",
          result.message ?? "Duplicate legal entity code.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/legal-entities/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: enterpriseTags,
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await EnterpriseFinanceService.deleteLegalEntity(
        id,
        tenantId,
        userId,
      );

      if ("error" in result) {
        if (result.error === "HAS_DEPENDENCIES") {
          return sendConflict(reply, "ENTITY_HAS_DEPENDENCIES", result.message);
        }
        return sendNotFound(reply, "Legal Entity");
      }

      return sendNoContent(reply);
    },
  );

  fastify.patch(
    "/projects/:projectId/legal-entity",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: enterpriseTags,
        params: projectIdParamSchema,
        body: assignProjectEntitySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const { legalEntityId } = assignProjectEntitySchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await EnterpriseFinanceService.assignProjectLegalEntity(
        projectId,
        tenantId,
        userId,
        legalEntityId,
      );

      if ("error" in result) {
        return sendNotFound(
          reply,
          result.error === "ENTITY_NOT_FOUND" ? "Legal Entity" : "Project",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // ── Accounting Periods (Fiscal Close Locks) ────────────────────────────────
  fastify.get(
    "/accounting-periods",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: enterpriseTags,
        querystring: z.object({
          legalEntityId: z.string().uuid().optional(),
          status: z.enum(["open", "soft_closed", "hard_closed"]).optional(),
        }),
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as {
        legalEntityId?: string;
        status?: string;
      };
      const result = await EnterpriseFinanceService.listAccountingPeriods(
        tenantId,
        query,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/accounting-periods",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: enterpriseTags,
        body: createAccountingPeriodSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateAccountingPeriodPayload;

      const result = await EnterpriseFinanceService.createAccountingPeriod(
        tenantId,
        userId,
        body,
      );

      if ("error" in result) {
        if (result.error === "OVERLAPPING_PERIOD") {
          return sendConflict(reply, "OVERLAPPING_PERIOD", result.message);
        }
        return sendNotFound(reply, "Legal Entity");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/accounting-periods/:id/status",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: enterpriseTags,
        params: idParamSchema,
        body: transitionAccountingPeriodSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as TransitionAccountingPeriodPayload;

      const result = await EnterpriseFinanceService.transitionAccountingPeriod(
        id,
        tenantId,
        userId,
        body,
      );

      if ("error" in result) {
        if (result.error === "HARD_CLOSED_IMMUTABLE") {
          return sendConflict(
            reply,
            "ACCOUNTING_PERIOD_HARD_CLOSED",
            result.message,
          );
        }
        return sendNotFound(reply, "Accounting Period");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // ── Multi-Currency FX Rates ────────────────────────────────────────────────
  fastify.get(
    "/fx-rates",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: enterpriseTags,
        querystring: z.object({
          baseCurrency: z.string().trim().length(3).optional(),
          quoteCurrency: z.string().trim().length(3).optional(),
        }),
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as {
        baseCurrency?: string;
        quoteCurrency?: string;
      };
      const result = await EnterpriseFinanceService.listFxRates(
        tenantId,
        query,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/fx-rates",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: enterpriseTags,
        body: upsertFxRateSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpsertFxRatePayload;

      const result = await EnterpriseFinanceService.upsertFxRate(
        tenantId,
        userId,
        body,
      );

      if ("error" in result) {
        return sendBadRequest(
          reply,
          "SAME_CURRENCY",
          result.message ?? "baseCurrency and quoteCurrency must differ.",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  // ── Consolidated Multi-Entity Rollup Report ────────────────────────────────
  fastify.get(
    "/consolidation/summary",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: enterpriseTags,
        querystring: consolidationQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = consolidationQuerySchema.parse(request.query || {});

      const result =
        await EnterpriseFinanceService.getConsolidatedFinancialReport(
          tenantId,
          query,
        );

      if ("error" in result) {
        return sendNotFound(reply, "Legal Entity");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
