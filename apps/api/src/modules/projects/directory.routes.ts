import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";

const createContactSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1),
  company: z.string().optional().nullable(),
  role: z.string().min(1),
  email: z.preprocess(
    (val) => (val === "" ? null : val),
    z.string().email().optional().nullable(),
  ),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isPrimary: z.boolean().default(false),
});

const updateContactSchema = z.object({
  name: z.string().min(1).optional(),
  company: z.string().optional().nullable(),
  role: z.string().min(1).optional(),
  email: z.preprocess(
    (val) => (val === "" ? null : val),
    z.string().email().optional().nullable(),
  ),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isPrimary: z.boolean().optional(),
});

export const directoryRoutes: FastifyPluginAsync = async (fastify) => {
  // Get combined directory for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    // Verify project exists
    const project = await fastify.prisma.project.findFirst({
      where: { id: projectId, tenantId },
    });

    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    // 1. Get Project Contacts
    const projectContacts = await fastify.prisma.projectContact.findMany({
      where: { projectId, tenantId },
      orderBy: { name: "asc" },
    });

    // 2. Get Subcontractors (from tenant level, or those with tasks in this project)
    // To be comprehensive, we can just fetch all active subcontractors in the tenant
    const subcontractors = await fastify.prisma.subcontractor.findMany({
      where: { tenantId, isActive: true },
      orderBy: { companyName: "asc" },
    });

    // 3. Get Project Team Members (TenantMemberships)
    const members = await fastify.prisma.tenantMembership.findMany({
      where: { tenantId },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true } },
      },
      orderBy: { user: { name: "asc" } },
    });

    // Format all to a unified contact list
    const directory = [
      ...projectContacts.map((c) => ({
        id: c.id,
        type: "project_contact",
        name: c.name,
        company: c.company,
        role: c.role,
        email: c.email,
        phone: c.phone,
        address: c.address,
        isPrimary: c.isPrimary,
        notes: c.notes,
      })),
      ...subcontractors.map((s) => ({
        id: s.id,
        type: "subcontractor",
        name: s.contactName || s.companyName,
        company: s.companyName,
        role: s.trade || "Subcontractor",
        email: s.email,
        phone: s.phone,
        address: s.address,
        isPrimary: false,
        notes: s.notes,
      })),
      ...members.map((m) => ({
        id: m.userId,
        type: "team_member",
        name: m.user.name,
        company: "Internal",
        role: m.role,
        email: m.user.email,
        phone: m.user.phone,
        address: null,
        isPrimary: false,
        notes: null,
      })),
    ];

    return reply.send({
      success: true,
      data: directory,
    });
  });

  // Create new project contact
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createContactSchema.parse(request.body);

    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });

    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    const contact = await fastify.prisma.projectContact.create({
      data: {
        tenantId,
        projectId: body.projectId,
        name: body.name,
        company: body.company,
        role: body.role,
        email: body.email,
        phone: body.phone,
        address: body.address,
        notes: body.notes,
        isPrimary: body.isPrimary,
        createdBy: userId,
      },
    });

    return reply.status(201).send({ success: true, data: contact });
  });

  // Update a contact
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateContactSchema.parse(request.body);

    const existing = await fastify.prisma.projectContact.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Contact not found" },
      });
    }

    const contact = await fastify.prisma.projectContact.update({
      where: { id },
      data: {
        ...body,
      },
    });

    return reply.send({ success: true, data: contact });
  });

  // Delete a contact
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const existing = await fastify.prisma.projectContact.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Contact not found" },
      });
    }

    await fastify.prisma.projectContact.delete({
      where: { id },
    });

    return reply.status(204).send();
  });
};
