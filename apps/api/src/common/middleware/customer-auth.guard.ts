import type { FastifyRequest, FastifyReply } from "fastify";
import { prisma } from "@pillar/database";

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
      return reply.status(403).send({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Only customers can access this route",
        },
      });
    }

    // Attach to request
    request.customerId = decoded.sub;
    request.tenantId = decoded.tenantId;

    // We verify the customer exists and is active
    const customer = await prisma.customerAccount.findUnique({
      where: { id: decoded.sub },
    });

    if (!customer || !customer.isActive) {
      return reply.status(401).send({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Customer account inactive or not found",
        },
      });
    }
  } catch {
    return reply.status(401).send({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Invalid or missing token",
      },
    });
  }
};
