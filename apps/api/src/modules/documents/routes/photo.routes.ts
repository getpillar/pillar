import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
  successResponseSchema,
} from "@/common/schemas/common.schema.js";
import * as PhotoService from "@/modules/documents/services/photo.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

const listPhotosQuerySchema = z.object({
  category: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

const uploadPhotoSchema = z.object({
  projectId: z.string().uuid(),
  reportId: z.string().uuid().optional(),
  url: z.string().url(),
  thumbnailUrl: z.string().url().optional(),
  caption: z.string().optional(),
  category: z
    .enum([
      "progress",
      "issue",
      "safety",
      "completion",
      "before",
      "after",
      "general",
    ])
    .optional(),
  location: z.string().optional(),
  takenAt: z.string().optional(),
});

const bulkPhotoItemSchema = z.object({
  url: z
    .string()
    .url("Photo URL must be a valid URL")
    .max(500, "Photo URL must not exceed 500 characters"),
  caption: z
    .string()
    .max(2000, "Caption must not exceed 2000 characters")
    .optional(),
  category: z
    .enum([
      "progress",
      "issue",
      "safety",
      "completion",
      "before",
      "after",
      "general",
    ])
    .optional(),
});

const bulkUploadPhotoSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  photos: z
    .array(bulkPhotoItemSchema)
    .min(1, "Photos array cannot be empty")
    .max(50, "Maximum 50 photos per request"),
});

const updatePhotoSchema = z.object({
  caption: z.string().optional(),
  category: z.string().optional(),
  location: z.string().optional(),
  annotations: z
    .array(
      z
        .object({
          id: z.string().optional(),
          type: z
            .enum(["text", "circle", "arrow", "rectangle", "path"])
            .optional(),
          x: z.number().optional(),
          y: z.number().optional(),
          width: z.number().optional(),
          height: z.number().optional(),
          text: z.string().optional(),
          color: z.string().optional(),
        })
        .catchall(z.unknown()),
    )
    .optional(),
});

export const photoRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Photos"],
        summary: "List photos for a project",
        params: projectIdParamSchema,
        querystring: listPhotosQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const {
        category,
        startDate,
        endDate,
        page = "1",
        limit = "50",
      } = request.query as Record<string, string>;

      const result = await PhotoService.getPhotos({
        projectId,
        tenantId,
        category,
        startDate,
        endDate,
        page,
        limit,
      });

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/projects/:projectId/by-date",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Photos"],
        summary: "Get photos grouped by date for a project",
        params: projectIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PhotoService.getPhotosByDate(projectId, tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/stats",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Photos"],
        summary: "Get photo statistics by category for a project",
        params: projectIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PhotoService.getPhotoStats(projectId, tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Photos"],
        summary: "Get photo by ID",
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PhotoService.getPhotoById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Photo");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Photos"],
        summary: "Upload a single photo metadata",
        body: uploadPhotoSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = uploadPhotoSchema.parse(request.body);

      const result = await PhotoService.uploadPhoto({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      request.log.info(
        {
          tenantId,
          userId,
          photoId: result.data?.id,
          projectId: body.projectId,
          category: body.category,
        },
        "[Photos] Photo created",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/bulk",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Photos"],
        summary: "Bulk upload photos metadata",
        body: bulkUploadPhotoSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const { projectId, photos } = bulkUploadPhotoSchema.parse(request.body);

      const result = await PhotoService.bulkUploadPhotos({
        tenantId,
        userId,
        projectId,
        photos,
      });

      if (result.error === "INVALID_INPUT") {
        return sendBadRequest(reply, "INVALID_INPUT", "Photos array required");
      }

      if (result.error === "TOO_MANY") {
        return sendBadRequest(
          reply,
          "TOO_MANY",
          "Maximum 50 photos per request",
        );
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      request.log.info(
        {
          tenantId,
          userId,
          projectId,
          count: Array.isArray(result.data) ? result.data.length : undefined,
        },
        "[Photos] Bulk photos created",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Photos"],
        summary: "Update photo metadata or annotations",
        params: idParamSchema,
        body: updatePhotoSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updatePhotoSchema.parse(request.body);

      const result = await PhotoService.updatePhoto(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Photo");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          photoId: id,
        },
        "[Photos] Photo updated",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: ["Photos"],
        summary: "Delete photo",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PhotoService.deletePhoto(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Photo");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          photoId: id,
        },
        "[Photos] Photo deleted",
      );

      return sendNoContent(reply);
    },
  );
};
