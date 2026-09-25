import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import * as SubcontractorPortalService from "@/modules/subcontractors/services/subcontractor-portal.service.js";
import { requireTenantId } from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendUnauthorized,
  sendForbidden,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

export const portalLoginLimiter = new RateLimiter(
  5,
  60 * 1000,
  "rl:sub-portal:login:",
);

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
    if (!(await portalLoginLimiter.check(request.ip))) {
      return sendTooManyRequests(
        reply,
        "TOO_MANY_REQUESTS",
        "Too many login attempts — please try again later",
      );
    }

    const body = loginSchema.parse(request.body);

    const result = await SubcontractorPortalService.loginSubcontractor(
      body.tenantId,
      body.email,
      body.accessToken,
      fastify.jwt.sign.bind(fastify.jwt),
    );

    if (result.error === "INVALID_CREDENTIALS") {
      return sendUnauthorized(
        reply,
        "INVALID_CREDENTIALS",
        "Invalid email or access token",
      );
    }

    const { subcontractor, token } = result.data!;

    await portalLoginLimiter.reset(request.ip);

    return sendSuccess(reply, {
      token,
      subcontractor: {
        id: subcontractor.id,
        companyName: subcontractor.companyName,
        contactName: subcontractor.contactName,
        email: subcontractor.email,
        trade: subcontractor.trade,
      },
    });
  });

  const verifySubToken = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return sendUnauthorized(reply, "UNAUTHORIZED", "Access token required");
    }

    try {
      const token = authHeader.slice(7);
      const decoded = fastify.jwt.verify<SubcontractorPortalJwtPayload>(token);
      if (decoded.type !== "subcontractor") {
        return sendForbidden(reply, "FORBIDDEN", "Invalid token type");
      }
      request.subcontractorId = decoded.subcontractorId;
      request.tenantId = decoded.tenantId;
    } catch {
      return sendUnauthorized(
        reply,
        "UNAUTHORIZED",
        "Invalid or expired token",
      );
    }
  };

  fastify.get(
    "/profile",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const subId = request.subcontractorId!;
      const tenantId = requireTenantId(request);

      const result = await SubcontractorPortalService.getSubcontractorProfile(
        subId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Subcontractor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/tasks",
    { preHandler: [verifySubToken] },
    async (request, reply) => {
      const subId = request.subcontractorId!;
      const tenantId = requireTenantId(request);

      const result = await SubcontractorPortalService.getSubcontractorTasks(
        subId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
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
      const tenantId = requireTenantId(request);
      const body = updateProgressSchema.parse(request.body);

      const result = await SubcontractorPortalService.updateTaskProgress(
        taskId,
        subId,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Task or not assigned to you");
      }

      return sendSuccess(reply, result.data);
    },
  );
};

declare module "fastify" {
  interface FastifyRequest {
    subcontractorId?: string;
  }
}
