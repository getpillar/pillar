import type { FastifyPluginAsync } from "fastify";
import { Role, createVendorSchema, updateVendorSchema } from "@pillar/shared";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import { vendorListQuerySchema } from "@/modules/procurement/schemas/procurement.schema.js";
import * as VendorService from "@/modules/procurement/services/vendor.service.js";
import {
  sendProcurementServiceError,
  setPaginationHeaders,
} from "@/modules/procurement/services/procurement.util.js";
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

const vendorTags = ["Procurement", "Vendors"];

export const vendorRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: vendorTags,
        summary: "List Vendors",
        querystring: vendorListQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = vendorListQuerySchema.parse(request.query ?? {});

      const result = await VendorService.getVendors(tenantId, query);

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: vendorTags,
        summary: "Get Vendor by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await VendorService.getVendorById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Vendor");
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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: vendorTags,
        summary: "Create Vendor",
        body: createVendorSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = createVendorSchema.parse(request.body);

      const result = await VendorService.createVendor({
        ...body,
        tenantId,
        email: body.email === null ? undefined : body.email,
      });

      if (!("data" in result)) {
        return sendProcurementServiceError(
          reply,
          result.error,
          result.message,
          "Vendor",
        );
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
      schema: {
        tags: vendorTags,
        summary: "Update Vendor",
        params: idParamSchema,
        body: updateVendorSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateVendorSchema.parse(request.body);

      const result = await VendorService.updateVendor(id, tenantId, body);

      if (!("data" in result)) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Vendor",
        );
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
      schema: {
        tags: vendorTags,
        summary: "Delete Vendor",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await VendorService.deleteVendor(id, tenantId);

      if (!("data" in result)) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Vendor",
        );
      }

      return sendNoContent(reply);
    },
  );
};
