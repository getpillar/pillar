import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as SubcontractorPortalService from "../services/subcontractor-portal.service.js";

const loginSchema = z.object({
  tenantId: z.string().uuid(),
  email: z.string().email(),
  accessToken: z.string().min(1),
});

const updateProgressSchema = z.object({
  progressPercent: z.number().int().min(0).max(100),
  notes: z.string().optional(),
});

type SubcontractorPortalJwtPayload = {
  subcontractorId: string;
  tenantId: string;
  type: "subcontractor";
};

export const subcontractorPortalRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.post("/auth/login", async (request, reply) => {
    const body = loginSchema.parse(request.body);

    const result = await SubcontractorPortalService.loginSubcontractor(
      body.tenantId,
      body.email,
      body.accessToken,
    );

    if (result.error === "INVALID_CREDENTIALS") {
      return reply.status(401).send({
        success: false,
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Invalid email or access token",
        },
      });
    }

    const subcontractor = result.data!;

    const token = fastify.jwt.sign(
      {
        subcontractorId: subcontractor.id,
        tenantId: subcontractor.tenantId,
        type: "subcontractor",
      },
      { expiresIn: "24h" },
    );

    return reply.send({
      success: true,
      data: {
        token,
        subcontractor: {
          id: subcontractor.id,
          companyName: subcontractor.companyName,
          contactName: subcontractor.contactName,
          email: subcontractor.email,
          trade: subcontractor.trade,
        },
      },
    });
  });

  const verifySubToken = async (
    request: {
      headers: { authorization?: string };
      subcontractorId?: string;
      tenantId?: string;
    },
    reply: { status: (code: number) => { send: (body: unknown) => void } },
  ) => {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Access token required" },
      });
    }

    try {
      const token = authHeader.slice(7);
      const decoded = fastify.jwt.verify<SubcontractorPortalJwtPayload>(token);
      if (decoded.type !== "subcontractor") {
        return reply.status(403).send({
          success: false,
          error: { code: "FORBIDDEN", message: "Invalid token type" },
        });
      }
      request.subcontractorId = decoded.subcontractorId;
      request.tenantId = decoded.tenantId;
    } catch {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Invalid or expired token" },
      });
    }
  };

  fastify.get(
    "/profile",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const subId = request.subcontractorId!;
      const tenantId = request.tenantId!;

      const result = await SubcontractorPortalService.getSubcontractorProfile(
        subId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Subcontractor not found" },
        });
      }

      return reply.send({ success: true, data: result.data });
    },
  );

  fastify.get(
    "/tasks",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const subId = request.subcontractorId!;
      const tenantId = request.tenantId!;

      const result = await SubcontractorPortalService.getSubcontractorTasks(
        subId,
        tenantId,
      );

      return reply.send({ success: true, data: result.data });
    },
  );

  fastify.patch(
    "/tasks/:taskId/progress",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const { taskId } = z
        .object({ taskId: z.string().uuid() })
        .parse(request.params);
      const subId = request.subcontractorId!;
      const tenantId = request.tenantId!;
      const body = updateProgressSchema.parse(request.body);

      const result = await SubcontractorPortalService.updateTaskProgress(
        taskId,
        subId,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: "Task not found or not assigned to you",
          },
        });
      }

      return reply.send({ success: true, data: result.data });
    },
  );
};

declare module "fastify" {
  interface FastifyRequest {
    subcontractorId?: string;
  }
}
