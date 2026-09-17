import type { FastifyRequest, FastifyReply } from "fastify";
import { prisma, tenantContext } from "@pillar/database";
import {
  sendForbidden,
  sendUnauthorized,
} from "@/common/utils/response.util.js";

declare module "fastify" {
  interface FastifyRequest {
    customerId?: string;
  }
}

export const requireCustomer = async (
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  try {
    const decoded = await request.jwtVerify<{
      sub: string;
      tenantId: string;
      type?: string;
    }>();

    if (decoded.type !== "customer") {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Only customers can access this route",
      );
    }

    if (!decoded.sub || !decoded.tenantId) {
      return sendUnauthorized(reply, "UNAUTHORIZED", "Invalid token payload");
    }

    // Explicitly scope the customer account query by both id and tenantId
    const customer = await prisma.customerAccount.findFirst({
      where: {
        id: decoded.sub,
        tenantId: decoded.tenantId,
      },
    });

    // Enforce tenant boundary: customer must exist, be active, and belong to the claimed tenantId
    if (
      !customer ||
      !customer.isActive ||
      customer.tenantId !== decoded.tenantId
    ) {
      return sendUnauthorized(
        reply,
        "UNAUTHORIZED",
        "Customer account inactive, not found, or tenant mismatch",
      );
    }

    // Attach verified customer and tenant context to request
    request.customerId = customer.id;
    request.tenantId = customer.tenantId;

    // Synchronize to Prisma AsyncLocalStorage context if available
    const store = tenantContext.getStore();
    if (store) {
      store.tenantId = customer.tenantId;
    }
  } catch {
    return sendUnauthorized(reply, "UNAUTHORIZED", "Invalid or missing token");
  }
};
