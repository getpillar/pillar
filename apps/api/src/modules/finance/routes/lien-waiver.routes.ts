import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import { reportsQueue } from "@/common/queues.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendAccepted } from "@/common/utils/response.util.js";

export const lienWaiverRoutes: FastifyPluginAsync = async (fastify) => {
  const createSchema = z.object({
    vendorId: z.string().uuid().optional(),
    type: z.enum(["CONDITIONAL", "UNCONDITIONAL"]),
    amount: z.number().positive(),
  });

  fastify.post(
    "/projects/:projectId/lien-waivers",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const data = createSchema.parse(request.body);

      // 1. Create the DRAFT record in the DB instantly
      const waiver = await fastify.prisma.lienWaiver.create({
        data: {
          tenantId,
          projectId,
          vendorId: data.vendorId,
          type: data.type,
          amount: data.amount,
          status: "DRAFT",
        },
      });

      // 2. Offload the heavy PDF generation to BullMQ background worker
      await reportsQueue.add("generate-lien-waiver", {
        tenantId,
        projectId,
        waiverId: waiver.id,
        type: data.type,
        amount: data.amount,
      });

      // 3. Return a 202 Accepted immediately so the frontend doesn't hang
      return sendAccepted(reply, { id: waiver.id, status: "DRAFT_PENDING" });
    },
  );

  fastify.get(
    "/projects/:projectId/lien-waivers",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const waivers = await fastify.prisma.lienWaiver.findMany({
        where: { tenantId, projectId },
        orderBy: { createdAt: "desc" },
      });

      return sendSuccess(reply, waivers);
    },
  );
};
