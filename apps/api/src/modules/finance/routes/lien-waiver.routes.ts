import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { backgroundQueue } from "../../../common/integrations/notifications.js"; // Using shared queue instance

export const lienWaiverRoutes: FastifyPluginAsync = async (fastify) => {
  const createSchema = z.object({
    vendorId: z.string().uuid().optional(),
    type: z.enum(["CONDITIONAL", "UNCONDITIONAL"]),
    amount: z.number().positive(),
  });

  fastify.post("/projects/:projectId/lien-waivers", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({ success: false, error: "Unauthorized" });
    }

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
    await backgroundQueue.add("generate-lien-waiver", {
      tenantId,
      projectId,
      waiverId: waiver.id,
      type: data.type,
      amount: data.amount,
    });

    // 3. Return a 202 Accepted immediately so the frontend doesn't hang
    return reply.status(202).send({
      success: true,
      message: "Lien Waiver generation started in the background",
      data: waiver,
    });
  });

  fastify.get("/projects/:projectId/lien-waivers", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = request.tenantId;

    if (!tenantId) return reply.status(401).send({ success: false });

    const waivers = await fastify.prisma.lienWaiver.findMany({
      where: { tenantId, projectId },
      orderBy: { createdAt: "desc" },
    });

    return reply.send({ success: true, data: waivers });
  });
};
