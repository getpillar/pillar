import { FastifyPluginAsync } from "fastify";
import { prisma } from "@pillar/database";
import { CreateBimModelSchema, CreateBimClashSchema } from "@pillar/shared";

const bimRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/bim-models",
    {
      schema: {
        tags: ["BIM"],
        params: {
          type: "object",
          properties: { projectId: { type: "string" } },
          required: ["projectId"],
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const user = request.user as { tenantId?: string } | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";

      const models = await prisma.bimModel.findMany({
        where: { projectId, tenantId },
        include: {
          uploader: {
            select: { id: true, name: true, avatarUrl: true },
          },
          _count: {
            select: { clashes: true },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      return reply.send(models);
    },
  );

  // Get a single BIM model and its clashes
  fastify.get(
    "/bim-models/:id",
    {
      schema: {
        tags: ["BIM"],
        params: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const model = await prisma.bimModel.findUnique({
        where: { id },
        include: {
          uploader: {
            select: { id: true, name: true, avatarUrl: true },
          },
          clashes: {
            include: {
              reporter: {
                select: { id: true, name: true, avatarUrl: true },
              },
            },
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!model) {
        return reply.status(404).send({ error: "BIM model not found" });
      }

      return reply.send(model);
    },
  );

  // Create a new BIM model record
  fastify.post(
    "/projects/:projectId/bim-models",
    {
      schema: {
        tags: ["BIM"],
        params: {
          type: "object",
          properties: { projectId: { type: "string" } },
          required: ["projectId"],
        },
        // Using any since Zod is handled in handler for simplicity or via Fastify validator
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const user = request.user as
        | { tenantId?: string; id?: string }
        | undefined;
      const tenantId = user?.tenantId || "placeholder-tenant";
      const userId = user?.id || "placeholder-user";

      const parsed = CreateBimModelSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: "Invalid payload", details: parsed.error });
      }

      const model = await prisma.bimModel.create({
        data: {
          ...parsed.data,
          projectId,
          tenantId,
          uploadedBy: userId,
        },
        include: {
          uploader: {
            select: { id: true, name: true, avatarUrl: true },
          },
        },
      });

      return reply.status(201).send(model);
    },
  );

  // Create a clash
  fastify.post(
    "/bim-models/:id/clashes",
    {
      schema: {
        tags: ["BIM"],
        params: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const user = request.user as { id?: string } | undefined;
      const userId = user?.id || "placeholder-user";

      const parsed = CreateBimClashSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: "Invalid payload", details: parsed.error });
      }

      const clash = await prisma.bimClash.create({
        data: {
          ...parsed.data,
          bimModelId: id,
          reportedBy: userId,
        },
        include: {
          reporter: {
            select: { id: true, name: true, avatarUrl: true },
          },
        },
      });

      return reply.status(201).send(clash);
    },
  );
};

export default bimRoutes;
