import { FastifyInstance } from "fastify";
import { prisma } from "@buildtrack/database";
import {
  createVendorSchema,
  updateVendorSchema,
  CreateVendorInput,
  UpdateVendorInput,
} from "@buildtrack/shared";
import { z } from "zod";

export async function vendorRoutes(fastify: FastifyInstance) {
  fastify.get("/", async (request, reply) => {
    const vendors = await prisma.vendor.findMany({
      where: {
        tenantId: request.tenantId!,
        isActive: true,
      },
      orderBy: { companyName: "asc" },
    });

    return reply.send({ data: vendors });
  });

  fastify.get(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const vendor = await prisma.vendor.findUnique({
        where: {
          id,
          tenantId: request.tenantId!,
        },
      });

      if (!vendor) {
        return reply.status(404).send({ error: "Vendor not found" });
      }

      return reply.send({ data: vendor });
    }
  );

  fastify.post(
    "/",
    {
      schema: {
        body: createVendorSchema,
      },
    },
    async (request, reply) => {
      const data = request.body as CreateVendorInput;

      // Check if vendor email already exists for tenant
      if (data.email) {
        const existing = await prisma.vendor.findUnique({
          where: {
            tenantId_email: {
              tenantId: request.tenantId!,
              email: data.email,
            },
          },
        });

        if (existing) {
          return reply.status(400).send({ error: "Vendor with this email already exists" });
        }
      }

      const vendor = await prisma.vendor.create({
        data: {
          ...data,
          tenantId: request.tenantId!,
        },
      });

      return reply.status(201).send({ data: vendor });
    }
  );

  fastify.patch(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: updateVendorSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const data = request.body as UpdateVendorInput;

      const vendor = await prisma.vendor.findUnique({
        where: {
          id,
          tenantId: request.tenantId!,
        },
      });

      if (!vendor) {
        return reply.status(404).send({ error: "Vendor not found" });
      }

      const updated = await prisma.vendor.update({
        where: { id },
        data,
      });

      return reply.send({ data: updated });
    }
  );

  fastify.delete(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const vendor = await prisma.vendor.findUnique({
        where: {
          id,
          tenantId: request.tenantId!,
        },
      });

      if (!vendor) {
        return reply.status(404).send({ error: "Vendor not found" });
      }

      await prisma.vendor.update({
        where: { id },
        data: { isActive: false },
      });

      return reply.status(204).send();
    }
  );
}
