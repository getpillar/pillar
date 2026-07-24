import type { FastifyRequest, FastifyReply } from "fastify";
import { prisma } from "@pillar/database";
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

    // Attach to request
    request.customerId = decoded.sub;
    request.tenantId = decoded.tenantId;

    // We verify the customer exists and is active
    const customer = await prisma.customerAccount.findUnique({
      where: { id: decoded.sub },
    });

    if (!customer || !customer.isActive) {
      return sendUnauthorized(
        reply,
        "UNAUTHORIZED",
        "Customer account inactive or not found",
      );
    }
  } catch {
    return sendUnauthorized(reply, "UNAUTHORIZED", "Invalid or missing token");
  }
};
