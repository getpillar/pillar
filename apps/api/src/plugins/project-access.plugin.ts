import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "@pillar/database";
import { Role } from "@pillar/shared";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";
import { cacheService } from "@/plugins/cache.plugin.js";
import { logger } from "@/common/logger.js";

const PUBLIC_PREFIXES = [
  "/health",
  "/metrics",
  "/api/v1/auth",
  "/auth",
  "/api/v1/invitations",
  "/invitations",
  "/api/v1/client/portal",
  "/client/portal",
  "/api/v1/client/view",
  "/client/view",
  "/api/v1/customer",
  "/customer",
  "/api/v1/sub-portal",
  "/sub-portal",
  "/portal",
  "/api/v1/erp/webhooks",
  "/erp/webhooks",
  "/api/v1/billing/webhook",
  "/billing/webhook",
  "/api/v1/email/webhooks",
  "/email/webhooks",
  "/api/v1/storage",
  "/storage",
  "/api/v1/sso",
  "/sso",
  "/api/v1/scim",
  "/scim",
];

const uuidSchema = z.string().uuid();

export type EntityProjectResolver = (
  id: string,
  tenantId: string,
) => Promise<string | null>;

export const ENTITY_RESOLVERS: Record<string, EntityProjectResolver> = {
  rfis: async (id, tenantId) => {
    const res = await prisma.rFI.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  tasks: async (id, tenantId) => {
    const res = await prisma.task.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "change-orders": async (id, tenantId) => {
    const res = await prisma.changeOrder.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  submittals: async (id, tenantId) => {
    const res = await prisma.submittal.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  inspections: async (id, tenantId) => {
    const res = await prisma.inspection.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "punch-list": async (id, tenantId) => {
    const res = await prisma.punchListItem.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "daily-reports": async (id, tenantId) => {
    const res = await prisma.dailyReport.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "weather-delays": async (id, tenantId) => {
    const res = await prisma.weatherDelay.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  permits: async (id, tenantId) => {
    const res = await prisma.permit.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "purchase-orders": async (id, tenantId) => {
    const res = await prisma.purchaseOrder.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "safety-incidents": async (id, tenantId) => {
    const res = await prisma.safetyIncident.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "payment-applications": async (id, tenantId) => {
    const res = await prisma.paymentApplication.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  photos: async (id, tenantId) => {
    const res = await prisma.photo.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  documents: async (id, tenantId) => {
    const res = await prisma.document.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "fip-checklists": async (id, tenantId) => {
    const res = await prisma.fipChecklist.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "utility-locates": async (id, tenantId) => {
    const res = await prisma.utilityLocate.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "site-logistics": async (id, tenantId) => {
    const res = await prisma.siteLogisticsPlan.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "tool-crib": async (id, tenantId) => {
    const res = await prisma.toolCribItem.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "waste-management": async (id, tenantId) => {
    const res = await prisma.dumpsterSwap.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "concrete-pours": async (id, tenantId) => {
    const res = await prisma.concretePour.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  expenses: async (id, tenantId) => {
    const res = await prisma.expense.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  budget: async (id, tenantId) => {
    const res = await prisma.budgetItem.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "lien-waivers": async (id, tenantId) => {
    const res = await prisma.lienWaiver.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  retainage: async (id, tenantId) => {
    const res = await prisma.retainageRecord.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "bim-models": async (id, tenantId) => {
    const res = await prisma.bimModel.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "fuel-logs": async (id, tenantId) => {
    const res = await prisma.fuelLog.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "mileage-logs": async (id, tenantId) => {
    const res = await prisma.mileageLog.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "tool-box-talks": async (id, tenantId) => {
    const res = await prisma.toolBoxTalk.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  "insurance-certificates": async (id, tenantId) => {
    const res = await prisma.insuranceCertificate.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { projectId: true },
    });
    return res?.projectId ?? null;
  },
  approvals: async (id, tenantId) => {
    const res = await prisma.documentApproval.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { document: { select: { projectId: true } } },
    });
    return res?.document?.projectId ?? null;
  },
  pins: async (id, tenantId) => {
    const res = await prisma.blueprintPin.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: {
        documentVersion: {
          select: { document: { select: { projectId: true } } },
        },
      },
    });
    return res?.documentVersion?.document?.projectId ?? null;
  },
  "document-versions": async (id, tenantId) => {
    const res = await prisma.documentVersion.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { document: { select: { projectId: true } } },
    });
    return res?.document?.projectId ?? null;
  },
};

export async function resolveEntityProjectId(
  entityType: string,
  entityId: string,
  tenantId: string,
): Promise<string | null> {
  const cacheKey = `entity-proj:${tenantId}:${entityType}:${entityId}`;
  const cached = await cacheService.get<string>(cacheKey);
  if (cached) {
    return cached;
  }

  // eslint-disable-next-line security/detect-object-injection
  const resolver = ENTITY_RESOLVERS[entityType];
  if (!resolver) {
    return null;
  }

  try {
    const resolved = await resolver(entityId, tenantId);
    if (resolved) {
      await cacheService.set(cacheKey, resolved, 30);
    }
    return resolved;
  } catch (error) {
    logger.error(
      { error, tenantId, entityType, entityId },
      "Error resolving entity project access",
    );
    return null;
  }
}

export function detectEntityType(
  routePattern: string,
  pathname: string,
): string | null {
  for (const entityKey of Object.keys(ENTITY_RESOLVERS)) {
    if (
      routePattern.includes(`/${entityKey}/:id`) ||
      routePattern.includes(`/${entityKey}/:`) ||
      pathname.includes(`/${entityKey}/`)
    ) {
      return entityKey;
    }
  }
  return null;
}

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

    // 3. Extract projectId from route params, query, body, or entity resolution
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

    // D. Request body: projectId or bulk array of items with projectId
    if (!projectId && request.body && typeof request.body === "object") {
      if (Array.isArray(request.body)) {
        // Bulk payload: find and verify all distinct projectIds
        const batchProjectIds = Array.from(
          new Set(
            request.body
              .map((item) =>
                item && typeof item === "object"
                  ? (item as Record<string, unknown>).projectId
                  : undefined,
              )
              .filter(
                (id): id is string =>
                  typeof id === "string" && uuidSchema.safeParse(id).success,
              ),
          ),
        );

        for (const batchPid of batchProjectIds) {
          const hasAccess = await verifyUserProjectAccess(
            request,
            reply,
            batchPid,
          );
          if (!hasAccess) {
            return;
          }
        }

        if (batchProjectIds.length > 0) {
          projectId = batchProjectIds[0];
          request.projectId = projectId;
          return;
        }
      } else {
        const bodyObj = request.body as Record<string, unknown>;
        if (typeof bodyObj.projectId === "string") {
          projectId = bodyObj.projectId;
        } else if (
          bodyObj.data &&
          typeof bodyObj.data === "object" &&
          typeof (bodyObj.data as Record<string, unknown>).projectId ===
            "string"
        ) {
          projectId = (bodyObj.data as Record<string, unknown>)
            .projectId as string;
        }
      }
    }

    // E. Route parameter resolution for project-scoped nested entities (:id, :documentId, :documentVersionId, :cardId)
    if (
      !projectId &&
      request.userRole !== Role.Owner &&
      request.userRole !== Role.Admin
    ) {
      if (
        typeof params.documentId === "string" &&
        uuidSchema.safeParse(params.documentId).success
      ) {
        const resolved = await resolveEntityProjectId(
          "documents",
          params.documentId,
          request.tenantId,
        );
        if (resolved) {
          projectId = resolved;
        }
      } else if (
        typeof params.documentVersionId === "string" &&
        uuidSchema.safeParse(params.documentVersionId).success
      ) {
        const resolved = await resolveEntityProjectId(
          "document-versions",
          params.documentVersionId,
          request.tenantId,
        );
        if (resolved) {
          projectId = resolved;
        }
      } else if (
        typeof params.cardId === "string" &&
        uuidSchema.safeParse(params.cardId).success
      ) {
        const card = await prisma.intelligenceCard.findFirst({
          where: { id: params.cardId, tenantId: request.tenantId },
          select: { projectId: true },
        });
        if (card?.projectId) {
          projectId = card.projectId;
        }
      } else if (
        typeof params.id === "string" &&
        uuidSchema.safeParse(params.id).success
      ) {
        const routePattern = request.routeOptions?.url || pathname;
        const entityType = detectEntityType(routePattern, pathname);
        if (entityType) {
          const resolved = await resolveEntityProjectId(
            entityType,
            params.id,
            request.tenantId,
          );
          if (resolved) {
            projectId = resolved;
          }
        }
      }
    }

    // F. Resolve body documentId / documentVersionId when body omitted projectId
    if (
      !projectId &&
      request.body &&
      typeof request.body === "object" &&
      !Array.isArray(request.body) &&
      request.userRole !== Role.Owner &&
      request.userRole !== Role.Admin
    ) {
      const bodyObj = request.body as Record<string, unknown>;
      if (
        typeof bodyObj.documentId === "string" &&
        uuidSchema.safeParse(bodyObj.documentId).success
      ) {
        const resolved = await resolveEntityProjectId(
          "documents",
          bodyObj.documentId,
          request.tenantId,
        );
        if (resolved) {
          projectId = resolved;
        }
      } else if (
        typeof bodyObj.documentVersionId === "string" &&
        uuidSchema.safeParse(bodyObj.documentVersionId).success
      ) {
        const resolved = await resolveEntityProjectId(
          "document-versions",
          bodyObj.documentVersionId,
          request.tenantId,
        );
        if (resolved) {
          projectId = resolved;
        }
      }
    }

    // If no projectId or not a valid UUID format, let request proceed to route validator
    if (!projectId || !uuidSchema.safeParse(projectId).success) {
      return;
    }

    request.projectId = projectId;

    if (reply.sent) {
      return;
    }

    // 4. Enforce project-level authorization across the entire application
    const hasAccess = await verifyUserProjectAccess(request, reply, projectId);
    if (!hasAccess) {
      return;
    }
  });
};

export const projectAccessPlugin = fp(projectAccessPluginAsync, {
  name: "project-access-plugin",
});
