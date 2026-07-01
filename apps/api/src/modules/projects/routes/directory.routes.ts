import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as DirectoryService from "../services/directory.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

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
  fastify.get("/projects/:projectId", { preHandler: [requireTenant] }, async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await DirectoryService.getProjectDirectory(
      projectId,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.post("/", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;

    const body = createContactSchema.parse(request.body);

    const result = await DirectoryService.createProjectContact({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const body = updateContactSchema.parse(request.body);

    const result = await DirectoryService.updateProjectContact(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Contact not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await DirectoryService.deleteProjectContact(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Contact not found" },
      });
    }

    return reply.status(204).send();
  });
};
