import path from "node:path";
import type { Readable } from "node:stream";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { storageService } from "@/common/services/storage.service.js";
import {
  sendCreated,
  sendNotFound,
  sendBadRequest,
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
        querystring: z.object({
          download: z.coerce.boolean().optional(),
        }),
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

      const query = request.query as { download?: boolean };
      const disposition = query?.download ? "attachment" : "inline";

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

      return reply.send(stream);
    },
  );

  // 2. PUT & POST /upload/* (Upload file)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleUpload = async (request: any, reply: any) => {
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

    let stream: Readable;
    let contentType =
      (request.headers["content-type"] as string) ||
      getMimeTypeFromFilename(path.basename(key));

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
      contentType = fileData.mimetype || contentType;
    } else if (
      request.body &&
      typeof (request.body as Readable).pipe === "function"
    ) {
      stream = request.body as Readable;
    } else if (request.raw) {
      stream = request.raw;
    } else {
      return sendBadRequest(
        reply,
        "MISSING_PAYLOAD",
        "Readable stream or multipart file body required",
      );
    }

    const result = await storageService.saveStream(key, stream, contentType);

    return sendCreated(reply, {
      key: result.storagePath,
      sizeBytes: result.sizeBytes,
      url: `/api/v1/storage/local/${result.storagePath}`,
    });
  };

  fastify.put(
    "/upload/*",
    {
      schema: {
        tags: storageTags,
        summary: "Upload Local Storage File (PUT)",
        description:
          "Upload raw binary stream or multipart file to local storage matching S3 presigned PUT uploads.",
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

      const exists = await storageService.fileExists(key);
      if (!exists) {
        return sendNotFound(reply, "File");
      }

      await storageService.deleteFile(key);
      return sendNoContent(reply);
    },
  );
};
