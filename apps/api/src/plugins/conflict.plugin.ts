import fp from "fastify-plugin";
import type { FastifyRequest, FastifyReply } from "fastify";
import { prisma } from "@pillar/database";
import { sendConflict } from "@/common/utils/response.util.js";

/**
 * Maps API route URL segments to Prisma model delegates.
 */
const ROUTE_MODEL_MAP: Record<string, string> = {
  tasks: "task",
  rfis: "rFI",
  projects: "project",
  "change-orders": "changeOrder",
  subcontractors: "subcontractor",
  permits: "permit",
  equipment: "equipment",
  documents: "document",
  submittals: "submittal",
  expenses: "expense",
  budget: "budget",
  crm: "lead",
  leads: "lead",
  properties: "property",
  "purchase-orders": "purchaseOrder",
  vendors: "vendor",
  shifts: "shift",
  timecards: "timecard",
  "safety-incidents": "safetyIncident",
  "punch-lists": "punchList",
  inspections: "inspection",
  "fip-checklists": "fipChecklist",
  "concrete-pours": "concretePour",
  "tool-crib": "toolCrib",
  "utility-locates": "utilityLocate",
  "waste-management": "wasteManagement",
  "daily-reports": "dailyReport",
  blueprints: "blueprint",
  "check-runs": "checkRun",
  "payment-applications": "paymentApplication",
  "lien-waivers": "lienWaiver",
};

/**
 * Resolves the Prisma model name from the route path or explicit config.
 */
export function resolveModelFromUrl(url: string): string | undefined {
  const cleanUrl = url ? (url.split("?")[0] ?? "") : "";
  const segments = cleanUrl.split("/").filter(Boolean).reverse();
  // Scan segments from right-to-left so nested/child resources take precedence
  for (const seg of segments) {
    // eslint-disable-next-line security/detect-object-injection
    if (seg && Object.prototype.hasOwnProperty.call(ROUTE_MODEL_MAP, seg)) {
      // eslint-disable-next-line security/detect-object-injection
      return ROUTE_MODEL_MAP[seg];
    }
  }
  return undefined;
}

/**
 * Checks whether the server record updatedAt is newer than the client base timestamp.
 * Includes a 1000ms grace period to handle minor clock skew and network jitter.
 */
export function isConflicted(
  serverUpdatedAt: Date | string | null | undefined,
  clientTimestamp: Date | string | number | null | undefined,
  gracePeriodMs = 1000,
): boolean {
  if (!serverUpdatedAt || !clientTimestamp) return false;
  const serverTime = new Date(serverUpdatedAt).getTime();
  const clientTime = new Date(clientTimestamp).getTime();

  if (isNaN(serverTime) || isNaN(clientTime)) return false;
  return serverTime > clientTime + gracePeriodMs;
}

export const conflictPlugin = fp(async (fastify) => {
  // Utility decorator on fastify instance
  fastify.decorate("isConflicted", isConflicted);

  // Decorator on reply to allow explicit in-route checks
  fastify.decorateReply(
    "assertNotModified",
    function (
      this: FastifyReply,
      existingUpdatedAt: Date | string | null | undefined,
      currentData?: unknown,
    ): boolean {
      const request = this.request;
      if (
        request.headers["x-force-override"] === "true" ||
        request.headers["x-force-override"] === "1"
      ) {
        return false;
      }

      const clientTimestampStr =
        (request.headers["if-unmodified-since"] as string | undefined) ||
        (request.headers["x-base-updated-at"] as string | undefined);

      if (!clientTimestampStr) return false;

      if (isConflicted(existingUpdatedAt, clientTimestampStr)) {
        const serverDate = new Date(existingUpdatedAt!).toISOString();
        const clientDate = new Date(clientTimestampStr).toISOString();

        sendConflict(
          this,
          "CONFLICT",
          "Resource has been modified since your last sync.",
          {
            serverUpdatedAt: serverDate,
            clientUpdatedAt: clientDate,
            ...(currentData ? { currentData } : {}),
          },
        );
        return true;
      }

      return false;
    },
  );

  // Global preHandler hook for mutating requests with conditional headers
  fastify.addHook(
    "preHandler",
    async (request: FastifyRequest, reply: FastifyReply) => {
      const method = request.method.toUpperCase();
      if (!["PATCH", "PUT", "DELETE"].includes(method)) {
        return;
      }

      // Skip if force override header is present (explicit conflict resolution by user)
      if (
        request.headers["x-force-override"] === "true" ||
        request.headers["x-force-override"] === "1"
      ) {
        return;
      }

      const clientTimestampStr =
        (request.headers["if-unmodified-since"] as string | undefined) ||
        (request.headers["x-base-updated-at"] as string | undefined);

      if (!clientTimestampStr) {
        return;
      }

      const clientTime = new Date(clientTimestampStr).getTime();
      if (isNaN(clientTime)) {
        return;
      }

      const tenantId = request.tenantId;
      const params = request.params as Record<string, string> | undefined;
      const id =
        params?.id ||
        params?.taskId ||
        params?.rfiId ||
        params?.projectId ||
        params?.leadId;

      if (!tenantId || !id) {
        return;
      }

      // Determine model
      const routeConfig = request.routeOptions?.config as unknown as
        | Record<string, unknown>
        | undefined;
      const explicitModel = routeConfig?.model as string | undefined;
      const modelName =
        explicitModel ||
        resolveModelFromUrl(request.routeOptions?.url || request.url);

      if (!modelName) {
        return;
      }

      try {
        // Type-safe delegate access
        // eslint-disable-next-line security/detect-object-injection
        const delegate = (prisma as unknown as Record<string, unknown>)[
          modelName
        ] as
          | {
              findFirst?: (
                args: unknown,
              ) => Promise<{ id: string; updatedAt?: Date } | null>;
            }
          | undefined;

        if (!delegate || typeof delegate.findFirst !== "function") {
          return;
        }

        const existing = await delegate.findFirst({
          where: { id, tenantId },
          select: { id: true, updatedAt: true },
        });

        if (
          existing?.updatedAt &&
          isConflicted(existing.updatedAt, clientTime)
        ) {
          return sendConflict(
            reply,
            "CONFLICT",
            "Resource has been modified since your last sync.",
            {
              serverUpdatedAt: existing.updatedAt.toISOString(),
              clientUpdatedAt: new Date(clientTime).toISOString(),
              id,
              model: modelName,
            },
          );
        }
      } catch (err) {
        request.log.warn(
          { err, model: modelName, id },
          "[ConflictPlugin] Error verifying record updatedAt against conditional header",
        );
      }
    },
  );
});

declare module "fastify" {
  interface FastifyInstance {
    isConflicted: typeof isConflicted;
  }
  interface FastifyReply {
    assertNotModified: (
      existingUpdatedAt: Date | string | null | undefined,
      currentData?: unknown,
    ) => boolean;
  }
}
