import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import * as SubcontractorService from "@/modules/subcontractors/services/subcontractor.service.js";
import * as GenomeService from "@/modules/subcontractors/services/genome.service.js";
import { prisma } from "@pillar/database";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
} from "@/common/utils/response.util.js";

const createSubcontractorSchema = z
  .object({
    companyName: z.string().optional(),
    name: z.string().optional(),
    contactName: z.string().optional(),
    email: z.string().email().optional().or(z.literal("")),
    contactEmail: z.string().email().optional().or(z.literal("")),
    phone: z.string().optional(),
    contactPhone: z.string().optional(),
    address: z.string().optional(),
    trade: z.string().optional(),
    licenseNumber: z.string().optional(),
    licenseExpiry: z.string().optional(),
    insuranceNumber: z.string().optional(),
    insuranceExpiry: z.string().optional(),
    notes: z.string().optional(),
  })
  .refine((data) => !!(data.companyName || data.name), {
    message: "Company name or name is required",
    path: ["companyName"],
  });

const updateSubcontractorSchema = z.object({
  companyName: z.string().optional(),
  name: z.string().optional(),
  contactName: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  contactEmail: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  contactPhone: z.string().optional(),
  address: z.string().optional(),
  trade: z.string().optional(),
  licenseNumber: z.string().optional(),
  licenseExpiry: z.string().optional(),
  insuranceNumber: z.string().optional(),
  insuranceExpiry: z.string().optional(),
  notes: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
  isActive: z.boolean().optional(),
  w9Url: z.string().url().optional(),
  insuranceCertUrl: z.string().url().optional(),
});

export const subcontractorRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const {
      trade,
      search,
      active,
      page: rawPage,
      limit: rawLimit,
    } = request.query as Record<string, string>;
    const page = rawPage ? parseInt(rawPage, 10) : 1;
    const limit = rawLimit ? parseInt(rawLimit, 10) : 25;

    const result = await SubcontractorService.getSubcontractors(tenantId, {
      trade,
      search,
      active,
      page,
      limit,
    });

    return sendSuccess(reply, result.data);
  });

  fastify.get(
    "/trades/list",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getTradesList(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/compliance/expiring",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getExpiringCompliance(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getSubcontractorById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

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

      const body = createSubcontractorSchema.parse(request.body);

      const result = await SubcontractorService.createSubcontractor({
        ...body,
        tenantId,
      });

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
      const body = updateSubcontractorSchema.parse(request.body);

      const result = await SubcontractorService.updateSubcontractor(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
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

      const result = await SubcontractorService.deleteSubcontractor(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/portal-access",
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

      const result = await SubcontractorService.enablePortalAccess(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/portal-access",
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

      const result = await SubcontractorService.disablePortalAccess(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/genome",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const genome = await prisma.subcontractorGenome.findFirst({
        where: { subcontractorId: id, tenantId },
      });

      // If not found, we can optionally calculate it immediately, but for now just return 404
      if (!genome) {
        return sendNotFound(reply, "SubcontractorGenome");
      }

      return sendSuccess(reply, genome);
    },
  );

  fastify.post(
    "/:id/genome/recalculate",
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

      // Check if sub exists
      const sub = await prisma.subcontractor.findUnique({
        where: { id, tenantId },
      });
      if (!sub) {
        return sendNotFound(reply, "Subcontractor");
      }

      const result = await GenomeService.calculateSubcontractorGenome(
        tenantId,
        id,
      );

      return sendSuccess(reply, result);
    },
  );

  fastify.post(
    "/:id/prequalify",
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

      const schema = z.object({
        emrRating: z.number().min(0),
        safetyIncidentsCount: z.number().min(0),
        workingCapital: z.number().min(0),
        singleProjectBondingLimit: z.number().min(0),
        aggregateBondingLimit: z.number().min(0).optional(),
        yearsInBusiness: z.number().min(0).optional(),
      });

      const body = schema.parse(request.body);

      const result = await SubcontractorService.savePrequalificationData(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/prequalify",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getPrequalificationStatus(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/scorecard",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SubcontractorService.getVendorScorecard(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
