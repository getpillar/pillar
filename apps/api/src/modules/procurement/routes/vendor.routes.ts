import type { FastifyPluginAsync } from "fastify";
import { createVendorSchema, updateVendorSchema } from "@pillar/shared";
import * as VendorService from "../services/vendor.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";

export const vendorRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const result = await VendorService.getVendors(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId!;

    const result = await VendorService.getVendorById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const body = createVendorSchema.parse(request.body);

    const result = await VendorService.createVendor({
      ...body,
      tenantId,
      email: body.email === null ? undefined : body.email,
    });

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: "Vendor with this email already exists",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId!;
    const body = updateVendorSchema.parse(request.body);

    const result = await VendorService.updateVendor(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId!;

    const result = await VendorService.deleteVendor(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    }

    return reply.status(204).send();
  });
};
