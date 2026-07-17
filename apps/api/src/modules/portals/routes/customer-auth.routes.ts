import type { FastifyPluginAsync } from "fastify";
import * as CustomerService from "../services/customer.service.js";
import { CustomerLoginSchema, CustomerRegisterSchema } from "@pillar/shared";
import { sendSuccess } from "@/common/utils/response.util.js";

// Public auth endpoints for customers
const customerAuthRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /api/v1/client/portal/auth/login
  // Using 'client/portal' in route prefix to bypass internal requireUser middleware
  fastify.post("/auth/login", async (request, reply) => {
    // Determine tenant from header or body if needed. Usually SaaS apps need a way to know the tenant for login,
    // or they lookup by email globally. Assuming header for now.
    const tenantId = request.headers["x-tenant-id"] as string;
    if (!tenantId) {
      return reply
        .status(400)
        .send({ success: false, error: { message: "Tenant ID required" } });
    }

    const body = CustomerLoginSchema.parse(request.body);
    const result = await CustomerService.login(tenantId, body);

    if (result.error === "UNAUTHORIZED") {
      return reply
        .status(401)
        .send({
          success: false,
          error: { code: "UNAUTHORIZED", message: result.message },
        });
    }

    const token = fastify.jwt.sign(
      {
        sub: result.data!.id,
        tenantId: result.data!.tenantId,
        type: "customer",
      },
      { expiresIn: "7d" },
    );

    return sendSuccess(reply, {
      token,
      customer: {
        id: result.data!.id,
        email: result.data!.email,
        firstName: result.data!.firstName,
        lastName: result.data!.lastName,
      },
    });
  });

  // POST /api/v1/client/portal/auth/register
  fastify.post("/auth/register", async (request, reply) => {
    const tenantId = request.headers["x-tenant-id"] as string;
    if (!tenantId) {
      return reply
        .status(400)
        .send({ success: false, error: { message: "Tenant ID required" } });
    }

    const body = CustomerRegisterSchema.parse(request.body);
    const result = await CustomerService.register(tenantId, body);

    if (result.error === "CONFLICT") {
      return reply
        .status(409)
        .send({
          success: false,
          error: { code: "CONFLICT", message: result.message },
        });
    }

    return sendSuccess(reply, {
      id: result.data!.id,
      email: result.data!.email,
    });
  });
};

export default customerAuthRoutes;
