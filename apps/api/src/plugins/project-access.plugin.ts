import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

const PUBLIC_PREFIXES = [
  "/health",
  "/api/v1/auth",
  "/auth",
  "/api/v1/invitations",
  "/invitations",
  "/api/v1/client/portal",
  "/client/portal",
  "/api/v1/customer",
  "/customer",
  "/api/v1/sub-portal",
  "/sub-portal",
  "/portal",
  "/api/v1/erp/webhooks",
  "/erp/webhooks",
];

const uuidSchema = z.string().uuid();

const projectAccessPluginAsync: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest("projectId", undefined);

  fastify.addHook("preHandler", async (request, reply) => {
    // 1. Skip if request has not passed authentication / tenant resolution
    if (!request.tenantId || !request.userId) {
      return;
    }

    // 2. Skip public routes or external portal endpoints
    const pathname = request.url.split("?")[0] ?? "";
    const isPublic = PUBLIC_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
    );
    if (isPublic) {
      return;
    }

    // 3. Extract projectId from route params, query, or body
    const params = (request.params ?? {}) as Record<string, unknown>;
    const query = (request.query ?? {}) as Record<string, unknown>;

    let projectId: string | undefined;

    // A. Route parameter: :projectId (e.g. /tasks/projects/:projectId, /rfis/projects/:projectId)
    if (typeof params.projectId === "string") {
      projectId = params.projectId;
    }
    // B. Query parameter: ?projectId=... (e.g. /expenses?projectId=..., /photos?projectId=...)
    else if (typeof query.projectId === "string") {
      projectId = query.projectId;
    }
    // C. Route parameter: :id when the route is specifically a project entity route
    else if (typeof params.id === "string") {
      const routePattern = request.routeOptions?.url || pathname;
      const isProjectEntityRoute =
        routePattern.includes("/projects/:id") ||
        pathname.startsWith("/api/v1/projects/") ||
        pathname.startsWith("/projects/");

      if (isProjectEntityRoute) {
        projectId = params.id;
      }
    }
    // D. Request body: { projectId: "..." }
    else if (
      request.body &&
      typeof request.body === "object" &&
      !Array.isArray(request.body) &&
      typeof (request.body as Record<string, unknown>).projectId === "string"
    ) {
      projectId = (request.body as Record<string, unknown>).projectId as string;
    }
    // E. Array request body: [{ projectId: "..." }]
    else if (Array.isArray(request.body) && request.body.length > 0) {
      const first = request.body[0] as Record<string, unknown> | undefined;
      if (first && typeof first.projectId === "string") {
        projectId = first.projectId;
      }
    }

    // If no projectId or not a valid UUID format, let request proceed to route validator
    if (!projectId || !uuidSchema.safeParse(projectId).success) {
      return;
    }

    request.projectId = projectId;

    // 4. Enforce project-level authorization across the entire application
    await verifyUserProjectAccess(request, reply, projectId);
  });
};

export const projectAccessPlugin = fp(projectAccessPluginAsync, {
  name: "project-access-plugin",
});
