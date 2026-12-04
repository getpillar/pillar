import path from "node:path";
import { Readable } from "node:stream";
import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { prisma, withSystemRlsBypass } from "@pillar/database";
import { Role } from "@pillar/shared";
import {
  storageService,
  type StorageSignatureScope,
} from "@/common/services/storage.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";
import {
  UploadSecurityError,
  prepareValidatedUploadStream,
  sendUploadSecurityError,
} from "@/common/utils/upload-security.util.js";
import {
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendUnauthorized,
  sendForbidden,
  sendNoContent,
} from "@/common/utils/response.util.js";

const storageTags = ["Storage"];

const MIME_TYPES_BY_EXT = new Map<string, string>([
  [".pdf", "application/pdf"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".gif", "image/gif"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
  [".csv", "text/csv"],
  [".tsv", "text/tab-separated-values"],
  [".txt", "text/plain"],
  [".html", "text/html"],
  [".htm", "text/html"],
  [".json", "application/json"],
  [".xml", "application/xml"],
  [".zip", "application/zip"],
  [".gz", "application/gzip"],
  [".tar", "application/x-tar"],
  [".dwg", "application/acad"],
  [".dxf", "application/dxf"],
  [".ifc", "application/x-step"],
  [".doc", "application/msword"],
  [
    ".docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  [".xls", "application/vnd.ms-excel"],
  [
    ".xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
  [".ppt", "application/vnd.ms-powerpoint"],
  [
    ".pptx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
  [".mp4", "video/mp4"],
  [".mov", "video/quicktime"],
]);

const DANGEROUS_INLINE_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".xhtml",
  ".shtml",
  ".mhtml",
  ".mht",
  ".svg",
  ".svgz",
  ".xml",
  ".xsl",
  ".xslt",
  ".js",
  ".mjs",
  ".css",
  ".swf",
  ".exe",
  ".bat",
  ".sh",
]);

export function getMimeTypeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return MIME_TYPES_BY_EXT.get(ext) || "application/octet-stream";
}

function parseAndValidateStorageKey(rawKey: string | undefined): {
  key?: string;
  error?: string;
} {
  if (!rawKey || rawKey.trim() === "") {
    return { error: "MISSING_KEY" };
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawKey);
  } catch {
    return { error: "INVALID_KEY" };
  }

  // Strip leading slashes to prevent root-resolution escapes
  const cleanKey = decoded.replace(/\\/g, "/").replace(/^\/+/, "");

  if (cleanKey.includes("\0") || cleanKey.includes("..")) {
    return { error: "INVALID_PATH" };
  }

  try {
    storageService.assertSafePath(cleanKey);
  } catch {
    return { error: "INVALID_PATH" };
  }

  return { key: cleanKey };
}

export const storageParamsSchema = z.object({
  "*": z.string().min(1, "Storage key is required"),
});

const uuidSchema = z.string().uuid();

const UPLOAD_ALLOWED_ROLES = new Set<Role>([
  Role.Owner,
  Role.Admin,
  Role.Manager,
  Role.Member,
]);

const DELETE_ALLOWED_ROLES = new Set<Role>([Role.Owner, Role.Admin]);

export const storageGetQuerySchema = z.object({
  download: z.coerce.boolean().optional(),
  expires: z.coerce.number().int().positive().optional(),
  signature: z.string().optional(),
  scope: z.enum(["portal"]).optional(),
  portalType: z.enum(["client", "customer", "subcontractor"]).optional(),
  portalSubject: z.string().min(1).max(200).optional(),
});

export const storageUploadQuerySchema = z.object({
  expires: z.coerce.number().int().positive().optional(),
  signature: z.string().optional(),
  scope: z.enum(["portal"]).optional(),
  portalType: z.enum(["client", "customer", "subcontractor"]).optional(),
  portalSubject: z.string().min(1).max(200).optional(),
});

async function resolveStorageProjectId(
  key: string,
  tenantId: string,
): Promise<string | null> {
  const keyParts = key.split("/");
  const potentialProjectId = keyParts[1];
  if (potentialProjectId && uuidSchema.safeParse(potentialProjectId).success) {
    return potentialProjectId;
  }

  try {
    if (prisma?.document && typeof prisma.document.findFirst === "function") {
      const doc = await prisma.document.findFirst({
        where: { tenantId, storagePath: key, deletedAt: null },
        select: { projectId: true },
      });
      if (doc?.projectId) {
        return doc.projectId;
      }
    }
    if (
      prisma?.documentVersion &&
      typeof prisma.documentVersion.findFirst === "function"
    ) {
      const version = await prisma.documentVersion.findFirst({
        where: { tenantId, storagePath: key, deletedAt: null },
        select: { document: { select: { projectId: true } } },
      });
      if (version?.document?.projectId) {
        return version.document.projectId;
      }
    }
  } catch {
    // DB lookup is best-effort for keys that omit a project UUID segment
  }

  return null;
}

async function verifyPortalScopeAuthorization(
  key: string,
  keyTenantId: string | undefined,
  keyProjectId: string | undefined,
  portalScope: StorageSignatureScope,
): Promise<boolean> {
  if (!keyTenantId) {
    return false;
  }

  const { portalType, portalSubject } = portalScope;

  if (portalType === "client") {
    if (keyProjectId && uuidSchema.safeParse(keyProjectId).success) {
      if (keyProjectId !== portalSubject) {
        return false;
      }
    } else {
      const resolvedProjectId = await resolveStorageProjectId(key, keyTenantId);
      if (resolvedProjectId !== portalSubject) {
        return false;
      }
    }

    if (
      typeof withSystemRlsBypass === "function" &&
      prisma?.project &&
      typeof prisma.project.findFirst === "function"
    ) {
      const project = await withSystemRlsBypass(() =>
        prisma.project.findFirst({
          where: {
            id: portalSubject,
            clientAccessEnabled: true,
            deletedAt: null,
          },
          select: { id: true, tenantId: true },
        }),
      );
      if (!project || project.tenantId !== keyTenantId) {
        return false;
      }
    }
    return true;
  }

  if (portalType === "subcontractor") {
    if (
      typeof withSystemRlsBypass === "function" &&
      prisma?.subcontractor &&
      typeof prisma.subcontractor.findFirst === "function"
    ) {
      const sub = await withSystemRlsBypass(() =>
        prisma.subcontractor.findFirst({
          where: {
            id: portalSubject,
            isActive: true,
            deletedAt: null,
            portalSecretHash: { not: null },
          },
          select: { id: true, tenantId: true },
        }),
      );
      if (!sub || sub.tenantId !== keyTenantId) {
        return false;
      }
    }
    return true;
  }

  if (portalType === "customer") {
    if (
      typeof withSystemRlsBypass === "function" &&
      prisma?.customerAccount &&
      typeof prisma.customerAccount.findFirst === "function"
    ) {
      const customer = await withSystemRlsBypass(() =>
        prisma.customerAccount.findFirst({
          where: {
            id: portalSubject,
            isActive: true,
            deletedAt: null,
          },
          select: { id: true, tenantId: true },
        }),
      );
      if (!customer || customer.tenantId !== keyTenantId) {
        return false;
      }
    }
    return true;
  }

  return false;
}

/**
 * Validates access to local storage:
 * 1. Verifies HMAC-SHA256 presigned URL signature (or explicit portal-scoped signature) and expiry if present.
 * 2. Otherwise enforces standard tenantPlugin-verified membership, role permissions, and project-level ACL
 *    (zero custom JWT fallback).
 */
async function verifyStorageAccess(
  action: "read" | "write" | "delete",
  key: string,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  const query = request.query as {
    expires?: number;
    signature?: string;
    scope?: "portal";
    portalType?: "client" | "customer" | "subcontractor";
    portalSubject?: string;
  };

  const keyParts = key.split("/");
  const keyTenantId = keyParts[0];

  // 1. Presigned HMAC signature validation
  if (
    query?.signature !== undefined ||
    query?.expires !== undefined ||
    query?.scope !== undefined ||
    query?.portalType !== undefined ||
    query?.portalSubject !== undefined
  ) {
    if (!query?.signature || query?.expires === undefined) {
      sendUnauthorized(
        reply,
        "INVALID_SIGNATURE",
        "Both expires and signature query parameters are required",
      );
      return false;
    }

    const expiresNum = Number(query.expires);
    if (!Number.isFinite(expiresNum) || expiresNum <= 0) {
      sendBadRequest(reply, "INVALID_EXPIRES", "Expires timestamp is invalid");
      return false;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (expiresNum < nowSeconds) {
      sendForbidden(reply, "URL_EXPIRED", "Presigned storage URL has expired");
      return false;
    }

    let portalScope: StorageSignatureScope | undefined;
    if (query.scope === "portal") {
      if (action !== "read") {
        sendForbidden(
          reply,
          "FORBIDDEN",
          "Portal-scoped storage tokens only permit read access",
        );
        return false;
      }
      if (!query.portalType || !query.portalSubject) {
        sendBadRequest(
          reply,
          "INVALID_PORTAL_SCOPE",
          "portalType and portalSubject are required for portal-scoped URLs",
        );
        return false;
      }
      portalScope = {
        scope: "portal",
        portalType: query.portalType,
        portalSubject: query.portalSubject,
      };
    } else if (query.portalType || query.portalSubject) {
      sendBadRequest(
        reply,
        "INVALID_SCOPE",
        "Portal parameters require scope=portal",
      );
      return false;
    }

    const isValidSignature =
      typeof storageService.verifyLocalSignature === "function"
        ? storageService.verifyLocalSignature(
            action,
            key,
            expiresNum,
            query.signature,
            portalScope,
          )
        : false;

    if (!isValidSignature) {
      sendUnauthorized(
        reply,
        "INVALID_SIGNATURE",
        "Invalid or tampered storage signature",
      );
      return false;
    }

    if (portalScope) {
      const portalAuthorized = await verifyPortalScopeAuthorization(
        key,
        keyTenantId,
        keyParts[1],
        portalScope,
      );
      if (!portalAuthorized) {
        sendForbidden(
          reply,
          "PORTAL_ACCESS_REVOKED",
          "Portal access has been revoked or does not cover the requested resource",
        );
        return false;
      }
    }

    return true;
  }

  // 2. Standard authenticated context (populated strictly by tenantPlugin after active TenantMembership verification)
  const tenantId = request.tenantId;
  const userId = request.userId;
  const userRole = request.userRole;

  if (!tenantId || !userId || !userRole) {
    sendUnauthorized(
      reply,
      "UNAUTHORIZED",
      "Authentication with verified tenant membership or valid presigned URL signature required",
    );
    return false;
  }

  // Strictly enforce tenant prefix ownership of the storage key
  if (!keyTenantId || keyTenantId !== tenantId) {
    sendForbidden(reply, "FORBIDDEN", "Cross-tenant storage access forbidden");
    return false;
  }

  // Enforce role permissions on mutating operations
  if (action === "write" && !UPLOAD_ALLOWED_ROLES.has(userRole)) {
    sendForbidden(
      reply,
      "FORBIDDEN",
      "Insufficient role permissions to upload storage files",
    );
    return false;
  }

  if (action === "delete" && !DELETE_ALLOWED_ROLES.has(userRole)) {
    sendForbidden(
      reply,
      "FORBIDDEN",
      "Insufficient role permissions to delete storage files",
    );
    return false;
  }

  // Enforce project-level ACL for non-Owner / non-Admin roles
  if (userRole !== Role.Owner && userRole !== Role.Admin) {
    const projectId = await resolveStorageProjectId(key, tenantId);
    if (!projectId) {
      sendForbidden(
        reply,
        "FORBIDDEN",
        "Insufficient permissions to access non-project storage objects",
      );
      return false;
    }

    const hasProjectAccess = await verifyUserProjectAccess(
      request,
      reply,
      projectId,
    );
    if (!hasProjectAccess) {
      return false;
    }
  }

  return true;
}

export const storageRoutes: FastifyPluginAsync = async (fastify) => {
  // Allow arbitrary binary streams for PUT/POST upload routes (non-multipart uploads)
  fastify.addContentTypeParser(
    /^((?!multipart).)*$/,
    (_request, payload, done) => {
      done(null, payload);
    },
  );

  // 1. GET /local/* (Download / View local storage file)
  fastify.get(
    "/local/*",
    {
      schema: {
        tags: storageTags,
        summary: "Download Local Storage File",
        description:
          "Download or stream a file stored via the local filesystem storage driver. Serves local presigned fallback URLs.",
        params: storageParamsSchema,
        querystring: storageGetQuerySchema,
      },
    },
    async (request, reply) => {
      const rawKey = (request.params as { "*": string })["*"];
      const { key, error } = parseAndValidateStorageKey(rawKey);

      if (error === "MISSING_KEY") {
        return sendBadRequest(reply, "MISSING_KEY", "Storage key is required");
      }
      if (error === "INVALID_KEY") {
        return sendBadRequest(reply, "INVALID_KEY", "Malformed storage key");
      }
      if (error === "INVALID_PATH" || !key) {
        return sendBadRequest(
          reply,
          "INVALID_PATH",
          "Path traversal attempt detected",
        );
      }

      const authorized = await verifyStorageAccess("read", key, request, reply);
      if (!authorized) {
        return;
      }

      const exists = await storageService.fileExists(key);
      if (!exists) {
        return sendNotFound(reply, "File");
      }

      const filename = path.basename(key);
      const mimeType = getMimeTypeFromFilename(filename);

      let metadata;
      try {
        metadata = await storageService.getFileMetadata(key);
      } catch {
        // Metadata reading is best-effort for headers
      }

      const stream = await storageService.getFileStream(key);

      const query = request.query as z.infer<typeof storageGetQuerySchema>;
      const ext = path.extname(filename).toLowerCase();
      const isDangerousInline = DANGEROUS_INLINE_EXTENSIONS.has(ext);
      const disposition =
        query?.download || isDangerousInline ? "attachment" : "inline";

      reply.header("Content-Type", mimeType);
      reply.header(
        "Content-Disposition",
        `${disposition}; filename="${encodeURIComponent(filename)}"`,
      );
      if (metadata?.sizeBytes && metadata.sizeBytes > 0) {
        reply.header("Content-Length", metadata.sizeBytes);
      }
      if (metadata?.lastModified) {
        reply.header("Last-Modified", metadata.lastModified.toUTCString());
      }
      reply.header("Cache-Control", "private, max-age=3600");
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("X-Frame-Options", "DENY");

      if (
        isDangerousInline ||
        mimeType === "image/svg+xml" ||
        mimeType === "text/html" ||
        mimeType === "application/xml"
      ) {
        reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
      }

      return reply.send(stream);
    },
  );

  // 2. PUT & POST /upload/* (Upload file)
  const handleUpload = async (
    request: FastifyRequest<{
      Params: { "*": string };
      Querystring: z.infer<typeof storageUploadQuerySchema>;
    }>,
    reply: FastifyReply,
  ) => {
    const rawKey = request.params["*"];
    const { key, error } = parseAndValidateStorageKey(rawKey);

    if (error === "MISSING_KEY") {
      return sendBadRequest(reply, "MISSING_KEY", "Storage key is required");
    }
    if (error === "INVALID_KEY") {
      return sendBadRequest(reply, "INVALID_KEY", "Malformed storage key");
    }
    if (error === "INVALID_PATH" || !key) {
      return sendBadRequest(
        reply,
        "INVALID_PATH",
        "Path traversal attempt detected",
      );
    }

    const authorized = await verifyStorageAccess("write", key, request, reply);
    if (!authorized) {
      return;
    }

    let stream: Readable;
    let filename = path.basename(key);
    let contentType =
      (request.headers["content-type"] as string) ||
      getMimeTypeFromFilename(filename);

    if (typeof request.isMultipart === "function" && request.isMultipart()) {
      const fileData = await request.file();
      if (!fileData) {
        return sendBadRequest(
          reply,
          "MISSING_FILE",
          "File is required for upload",
        );
      }
      stream = fileData.file;
      filename = fileData.filename || filename;
      contentType = fileData.mimetype || contentType;
    } else if (
      request.body &&
      typeof (request.body as Readable).pipe === "function"
    ) {
      stream = request.body as Readable;
    } else if (
      typeof request.body === "string" ||
      Buffer.isBuffer(request.body)
    ) {
      stream = Readable.from([
        typeof request.body === "string"
          ? Buffer.from(request.body)
          : request.body,
      ]);
    } else if (request.raw) {
      stream = request.raw;
    } else {
      return sendBadRequest(
        reply,
        "MISSING_PAYLOAD",
        "Readable stream or multipart file body required",
      );
    }

    const rawContentLength = request.headers["content-length"];
    const declaredSizeBytes =
      typeof rawContentLength === "string" && /^\d+$/.test(rawContentLength)
        ? Number(rawContentLength)
        : undefined;
    const keyTenantId = request.tenantId || key.split("/")[0];

    try {
      const { validatedStream, resolvedMimeType } =
        await prepareValidatedUploadStream({
          stream,
          filename,
          contentType,
          tenantId: keyTenantId,
          declaredSizeBytes,
        });

      const result = await storageService.saveStream(
        key,
        validatedStream,
        resolvedMimeType,
      );

      return sendCreated(reply, {
        key: result.storagePath,
        sizeBytes: result.sizeBytes,
        url: `/api/v1/storage/local/${result.storagePath}`,
      });
    } catch (err) {
      if (err instanceof UploadSecurityError) {
        return sendUploadSecurityError(reply, err);
      }
      throw err;
    }
  };

  fastify.put(
    "/upload/*",
    {
      schema: {
        tags: storageTags,
        summary: "Upload Local Storage File (PUT)",
        description:
          "Upload raw binary stream or multipart file to local storage matching S3 presigned PUT uploads.",
        params: storageParamsSchema,
        querystring: storageUploadQuerySchema,
      },
    },
    handleUpload,
  );

  fastify.post(
    "/upload/*",
    {
      schema: {
        tags: storageTags,
        summary: "Upload Local Storage File (POST)",
        description:
          "Upload multipart file or binary stream to local storage matching presigned upload fallbacks.",
        params: storageParamsSchema,
        querystring: storageUploadQuerySchema,
      },
    },
    handleUpload,
  );

  // 4. DELETE /local/* (Delete file)
  fastify.delete(
    "/local/*",
    {
      schema: {
        tags: storageTags,
        summary: "Delete Local Storage File",
        description: "Delete a file from local storage.",
        params: storageParamsSchema,
        querystring: storageUploadQuerySchema,
      },
    },
    async (request, reply) => {
      const rawKey = (request.params as { "*": string })["*"];
      const { key, error } = parseAndValidateStorageKey(rawKey);

      if (error === "MISSING_KEY") {
        return sendBadRequest(reply, "MISSING_KEY", "Storage key is required");
      }
      if (error === "INVALID_KEY") {
        return sendBadRequest(reply, "INVALID_KEY", "Malformed storage key");
      }
      if (error === "INVALID_PATH" || !key) {
        return sendBadRequest(
          reply,
          "INVALID_PATH",
          "Path traversal attempt detected",
        );
      }

      const authorized = await verifyStorageAccess(
        "delete",
        key,
        request,
        reply,
      );
      if (!authorized) {
        return;
      }

      const exists = await storageService.fileExists(key);
      if (!exists) {
        return sendNotFound(reply, "File");
      }

      await storageService.deleteFile(key);
      return sendNoContent(reply);
    },
  );
};
