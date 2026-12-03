import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { tenantContext } from "@pillar/database";
import {
  SubcontractorPortalLoginSchema,
  SubcontractorTaskProgressSchema,
  SubcontractorTaskIdParamSchema,
} from "@pillar/shared";
import * as SubcontractorPortalService from "@/modules/subcontractors/services/subcontractor-portal.service.js";
import { requireTenantId } from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendUnauthorized,
  sendForbidden,
} from "@/common/utils/response.util.js";
import {
  RateLimiter,
  enforceRateLimit,
  AccountLockoutTracker,
  buildAccountLockoutKey,
  enforceAccountLockout,
  recordAccountLockoutFailure,
} from "@/common/utils/rate-limiter.util.js";

const portalTags = ["Subcontractor Portal"];

export const portalLoginLimiter = new RateLimiter(
  5,
  60 * 1000,
  "rl:sub-portal:login:",
  { failClosed: true },
);
export const portalAccountLockout = new AccountLockoutTracker(
  "rl:sub-portal:acct-lock:",
  { failClosed: true },
);

type SubcontractorPortalJwtPayload = {
  subcontractorId: string;
  tenantId: string;
  type: "subcontractor";
};

export const subcontractorPortalRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.post(
    "/auth/login",
    {
      schema: {
        tags: portalTags,
        summary: "Subcontractor Portal Login",
        description:
          "Authenticate a subcontractor using tenant ID, email, and one-time access token to receive a scoped portal JWT.",
        body: SubcontractorPortalLoginSchema,
      },
    },
    async (request, reply) => {
      if (
        !(await enforceRateLimit(
          portalLoginLimiter,
          request.ip,
          reply,
          "TOO_MANY_REQUESTS",
          "Too many login attempts — please try again later",
        ))
      ) {
        return;
      }

      const body = SubcontractorPortalLoginSchema.parse(request.body);
      const accountKey = buildAccountLockoutKey(body.email, body.tenantId);

      if (
        !(await enforceAccountLockout(
          portalAccountLockout,
          accountKey,
          reply,
          "TOO_MANY_REQUESTS",
        ))
      ) {
        return;
      }

      const store = tenantContext.getStore();
      if (store) {
        store.tenantId = body.tenantId;
      }

      const result = await SubcontractorPortalService.loginSubcontractor(
        body.tenantId,
        body.email,
        body.accessToken,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "INVALID_CREDENTIALS") {
        if (store) {
          store.tenantId = undefined;
        }
        if (
          !(await recordAccountLockoutFailure(
            portalAccountLockout,
            accountKey,
            reply,
          ))
        ) {
          return;
        }
        return sendUnauthorized(
          reply,
          "INVALID_CREDENTIALS",
          "Invalid email or access token",
        );
      }

      const { subcontractor, token } = result.data!;

      await Promise.all([
        portalLoginLimiter.reset(request.ip),
        portalAccountLockout.reset(accountKey),
      ]);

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
    },
  );

  const verifySubToken = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return sendUnauthorized(reply, "UNAUTHORIZED", "Access token required");
    }

    const store = tenantContext.getStore();

    try {
      const decoded = await request.jwtVerify<SubcontractorPortalJwtPayload>();
      if (!decoded || decoded.type !== "subcontractor") {
        return sendForbidden(reply, "FORBIDDEN", "Invalid token type");
      }

      if (
        !decoded.subcontractorId ||
        typeof decoded.subcontractorId !== "string" ||
        !decoded.tenantId ||
        typeof decoded.tenantId !== "string" ||
        !z.string().uuid().safeParse(decoded.tenantId).success
      ) {
        return sendUnauthorized(reply, "UNAUTHORIZED", "Invalid token payload");
      }

      // Sync verified tenantId into Prisma AsyncLocalStorage before querying DB
      // so tenantMiddleware and PostgreSQL FORCE ROW LEVEL SECURITY scope queries.
      if (store) {
        store.tenantId = decoded.tenantId;
      }

      const isActive =
        await SubcontractorPortalService.verifyActiveSubcontractor(
          decoded.subcontractorId,
          decoded.tenantId,
        );

      if (!isActive) {
        if (store) {
          store.tenantId = undefined;
        }
        return sendUnauthorized(
          reply,
          "UNAUTHORIZED",
          "Subcontractor account inactive, portal access revoked, or tenant mismatch",
        );
      }

      request.subcontractorId = decoded.subcontractorId;
      request.tenantId = decoded.tenantId;
    } catch {
      if (store) {
        store.tenantId = undefined;
      }
      return sendUnauthorized(
        reply,
        "UNAUTHORIZED",
        "Invalid or expired token",
      );
    }
  };

  fastify.get(
    "/profile",
    {
      schema: {
        tags: portalTags,
        summary: "Get Subcontractor Profile",
        description:
          "Retrieve basic profile information for the authenticated subcontractor.",
      },
      preHandler: [verifySubToken],
    },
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
    {
      schema: {
        tags: portalTags,
        summary: "List Subcontractor Tasks",
        description:
          "Retrieve tasks assigned to the authenticated subcontractor across projects.",
      },
      preHandler: [verifySubToken],
    },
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
    {
      schema: {
        tags: portalTags,
        summary: "Update Task Progress",
        description:
          "Update completion percentage and status notes for an assigned task.",
        params: SubcontractorTaskIdParamSchema,
        body: SubcontractorTaskProgressSchema,
      },
      preHandler: [verifySubToken],
    },
    async (request, reply) => {
      const { taskId } = SubcontractorTaskIdParamSchema.parse(request.params);
      const subId = request.subcontractorId!;
      const tenantId = requireTenantId(request);
      const body = SubcontractorTaskProgressSchema.parse(request.body);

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
