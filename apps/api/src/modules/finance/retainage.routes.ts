import type { FastifyPluginAsync } from "fastify";
import { prisma } from "@buildtrack/database";
import { 
  CreateRetainageRecordSchema, 
  RequestRetainageReleaseSchema 
} from "@buildtrack/shared";
import { z } from "zod";

const retainageRoutes: FastifyPluginAsync = async (fastify) => {
  
  // Get all retainage records for a project
  fastify.get(
    "/project/:projectId",
    {
      schema: {
        tags: ["Retainage"],
        params: z.object({ projectId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const user = request.user as { tenantId?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";

      const records = await prisma.retainageRecord.findMany({
        where: { projectId, tenantId },
        include: {
          releases: true,
        },
        orderBy: { createdAt: "desc" },
      });

      return reply.send(records);
    }
  );

  // Get project retainage summary
  fastify.get(
    "/project/:projectId/summary",
    {
      schema: {
        tags: ["Retainage"],
        params: z.object({ projectId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const user = request.user as { tenantId?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";

      const result = await prisma.retainageRecord.aggregate({
        where: { projectId, tenantId },
        _sum: {
          retainedAmount: true,
          releasedAmount: true,
          balanceHeld: true,
        },
      });

      return reply.send({
        totalHeld: Number(result._sum.retainedAmount || 0),
        totalReleased: Number(result._sum.releasedAmount || 0),
        currentBalance: Number(result._sum.balanceHeld || 0),
      });
    }
  );

  // Get single retainage record
  fastify.get(
    "/:id",
    {
      schema: {
        tags: ["Retainage"],
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const user = request.user as { tenantId?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";

      const record = await prisma.retainageRecord.findUnique({
        where: { id, tenantId },
        include: {
          releases: {
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!record) {
        return reply.status(404).send({ error: "Retainage record not found" });
      }

      return reply.send(record);
    }
  );

  // Create retainage record
  fastify.post(
    "/",
    {
      schema: {
        tags: ["Retainage"],
        body: CreateRetainageRecordSchema,
      },
    },
    async (request, reply) => {
      const user = request.user as { tenantId?: string; id?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";
      const userId = user?.id || "placeholder-user";

      const body = request.body as z.infer<typeof CreateRetainageRecordSchema>;

      const balanceHeld = Number(body.retainedAmount); // initial balance

      const record = await prisma.retainageRecord.create({
        data: {
          ...body,
          tenantId,
          createdBy: userId,
          balanceHeld,
          periodFrom: new Date(body.periodFrom),
          periodTo: new Date(body.periodTo),
          status: "held",
        },
      });

      return reply.status(201).send(record);
    }
  );

  // Request a release
  fastify.post(
    "/:id/releases",
    {
      schema: {
        tags: ["Retainage"],
        params: z.object({ id: z.string().uuid() }),
        body: RequestRetainageReleaseSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const user = request.user as { tenantId?: string; id?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";
      const userId = user?.id || "placeholder-user";

      const body = request.body as z.infer<typeof RequestRetainageReleaseSchema>;

      const record = await prisma.retainageRecord.findUnique({
        where: { id, tenantId },
      });

      if (!record) {
        return reply.status(404).send({ error: "Retainage record not found" });
      }

      if (Number(body.releaseAmount) > Number(record.balanceHeld)) {
        return reply.status(400).send({ error: "Release amount exceeds balance held" });
      }

      const release = await prisma.retainageRelease.create({
        data: {
          tenantId,
          retainageRecordId: id,
          releaseAmount: body.releaseAmount,
          releaseDate: new Date(body.releaseDate),
          releaseReason: body.releaseReason,
          status: "pending",
          requestedBy: userId,
          notes: body.notes,
          conditions: body.conditions ? body.conditions : [],
        },
      });

      return reply.status(201).send(release);
    }
  );

  // Approve a release
  fastify.post(
    "/releases/:releaseId/approve",
    {
      schema: {
        tags: ["Retainage"],
        params: z.object({ releaseId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { releaseId } = request.params as { releaseId: string };
      const user = request.user as { tenantId?: string; id?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";
      const userId = user?.id || "placeholder-user";

      const release = await prisma.retainageRelease.findUnique({
        where: { id: releaseId, tenantId },
        include: { retainageRecord: true },
      });

      if (!release) {
        return reply.status(404).send({ error: "Release not found" });
      }

      if (release.status !== "pending") {
        return reply.status(400).send({ error: "Release is not pending" });
      }

      // Start transaction to update release and record
      const result = await prisma.$transaction(async (tx) => {
        const approvedRelease = await tx.retainageRelease.update({
          where: { id: releaseId },
          data: {
            status: "approved",
            approvedBy: userId,
            approvedAt: new Date(),
          },
        });

        const newReleasedAmount = Number(release.retainageRecord.releasedAmount) + Number(release.releaseAmount);
        const newBalanceHeld = Number(release.retainageRecord.retainedAmount) - newReleasedAmount;
        
        let newStatus = "partially_released";
        if (newBalanceHeld <= 0) {
          newStatus = "released";
        }

        const updatedRecord = await tx.retainageRecord.update({
          where: { id: release.retainageRecordId },
          data: {
            releasedAmount: newReleasedAmount,
            balanceHeld: newBalanceHeld,
            status: newStatus,
          },
        });

        return { release: approvedRelease, record: updatedRecord };
      });

      return reply.send(result.release);
    }
  );

  // Mark release as paid
  fastify.post(
    "/releases/:releaseId/mark-paid",
    {
      schema: {
        tags: ["Retainage"],
        params: z.object({ releaseId: z.string().uuid() }),
        body: z.object({ checkNumber: z.string().optional() }),
      },
    },
    async (request, reply) => {
      const { releaseId } = request.params as { releaseId: string };
      const user = request.user as { tenantId?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";

      const body = request.body as { checkNumber?: string };

      const release = await prisma.retainageRelease.findUnique({
        where: { id: releaseId, tenantId },
      });

      if (!release) {
        return reply.status(404).send({ error: "Release not found" });
      }

      if (release.status !== "approved") {
        return reply.status(400).send({ error: "Release must be approved before marking as paid" });
      }

      const updatedRelease = await prisma.retainageRelease.update({
        where: { id: releaseId },
        data: {
          status: "paid",
          paidAt: new Date(),
          checkNumber: body.checkNumber,
        },
      });

      return reply.send(updatedRelease);
    }
  );
};

export default retainageRoutes;
