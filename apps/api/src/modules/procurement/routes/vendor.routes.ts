import type { FastifyPluginAsync } from "fastify";
import { Role, createVendorSchema, updateVendorSchema } from "@pillar/shared";
import * as VendorService from "@/modules/procurement/services/vendor.service.js";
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
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";

export const vendorRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);

    const result = await VendorService.getVendors(tenantId);

    return sendSuccess(reply, result.data);
  });

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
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
      ],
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
        return sendConflict(reply, "CONFLICT", result.message);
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
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = updateVendorSchema.parse(request.body);

      const result = await VendorService.updateVendor(id, tenantId, body);

      if (!("data" in result)) {
        if (result.error === "CONFLICT") {
          return sendConflict(reply, "CONFLICT", result.message);
        }
        return sendNotFound(reply, "Vendor");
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
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await VendorService.deleteVendor(id, tenantId);

      if (!("data" in result)) {
        if (result.error === "CONFLICT") {
          return sendConflict(reply, "CONFLICT", result.message);
        }
        return sendNotFound(reply, "Vendor");
      }

      return sendNoContent(reply);
    },
  );
};
