import { Readable } from "node:stream";
import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Prisma } from "@pillar/database";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { Role } from "@pillar/shared";
import {
  sendCreated,
  sendConflict,
  sendSuccess,
} from "@/common/utils/response.util.js";
import { ClosedPeriodError } from "@/modules/finance/domain/accounting-period.rules.js";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";

const ledgerQuerySchema = z.object({
  limit: z.coerce.number().min(1).max(500).optional().default(50),
  offset: z.coerce.number().min(0).optional().default(0),
  currency: z.string().trim().length(3).optional(),
  entryType: z.enum(["CREDIT", "DEBIT"]).optional(),
  sourceCategory: z
    .enum([
      "EXPENSE",
      "PAYMENT_APPLICATION",
      "PURCHASE_ORDER",
      "CHECK_RUN",
      "CHANGE_ORDER",
      "RETAINAGE",
      "MANUAL_ADJUSTMENT",
    ])
    .optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  search: z.string().optional(),
});

const createLedgerEntrySchema = z.object({
  amount: z.number().positive(),
  currency: z.string().length(3).optional().default("USD"),
  entryType: z.enum(["CREDIT", "DEBIT"]),
  sourceCategory: z
    .enum([
      "EXPENSE",
      "PAYMENT_APPLICATION",
      "PURCHASE_ORDER",
      "CHECK_RUN",
      "CHANGE_ORDER",
      "RETAINAGE",
      "MANUAL_ADJUSTMENT",
    ])
    .optional()
    .default("MANUAL_ADJUSTMENT"),
  sourceId: z.string().optional(),
  description: z.string().min(1, "Description is required"),
  metadata: z.record(z.unknown()).optional(),
  postingDate: z.string().optional(),
  fxRate: z.number().positive().optional(),
});

const ledgerTags = ["Finance", "Ledger"];

export const ledgerRoutes: FastifyPluginAsync = async (fastify) => {
  // Get Project Financial Ledger
  fastify.get(
    "/projects/:projectId/ledger",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ledgerTags,
        summary: "Get Project Financial Ledger",
        params: projectIdParamSchema,
        querystring: ledgerQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = ledgerQuerySchema.parse(request.query || {});
      const tenantId = requireTenantId(request);

      const ledgerData = await ledgerService.getProjectLedger(
        tenantId,
        projectId,
        query,
      );

      return sendSuccess(reply, ledgerData);
    },
  );

  // Record Manual Ledger Entry / Adjustment
  fastify.post(
    "/projects/:projectId/ledger",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ledgerTags,
        summary: "Record Manual Ledger Entry",
        params: projectIdParamSchema,
        body: createLedgerEntrySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const body = createLedgerEntrySchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      try {
        const record = await ledgerService.recordEntry({
          tenantId,
          projectId,
          amount: body.amount,
          currency: body.currency,
          entryType: body.entryType,
          sourceCategory: body.sourceCategory,
          sourceId: body.sourceId || `ADJ-${Date.now()}`,
          description: body.description,
          metadata: (body.metadata as Prisma.InputJsonValue) || undefined,
          recordedBy: userId,
          postingDate: body.postingDate,
          fxRate: body.fxRate,
        });

        return sendCreated(reply, record);
      } catch (err) {
        if (err instanceof ClosedPeriodError) {
          return sendConflict(reply, err.code, err.message);
        }
        throw err;
      }
    },
  );

  // Export Financial Ledger as CSV
  fastify.get(
    "/projects/:projectId/ledger/export/csv",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: ledgerTags,
        summary: "Export Financial Ledger as CSV",
        params: projectIdParamSchema,
        querystring: ledgerQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = ledgerQuerySchema.parse(request.query || {});
      const tenantId = requireTenantId(request);

      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header(
        "Content-Disposition",
        `attachment; filename="project_${projectId.slice(0, 8)}_ledger.csv"`,
      );

      if (
        "streamProjectLedgerCsv" in ledgerService &&
        typeof ledgerService.streamProjectLedgerCsv === "function"
      ) {
        return reply.send(
          Readable.from(
            ledgerService.streamProjectLedgerCsv(tenantId, projectId, {
              ...query,
              limit: 5000,
              offset: 0,
            }),
          ),
        );
      }

      // Fallback for mocked tests that only stub getProjectLedger + generateCsv
      const { records } = await ledgerService.getProjectLedger(
        tenantId,
        projectId,
        { ...query, limit: 5000, offset: 0 },
      );

      const csvContent = ledgerService.generateCsv(records);
      return reply.send(csvContent);
    },
  );
};
