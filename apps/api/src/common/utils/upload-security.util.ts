import net from "node:net";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import type { FastifyReply } from "fastify";
import * as pillarConfig from "@pillar/config";
import { prisma } from "@pillar/database";
import { logger } from "@/common/logger.js";

export const DEFAULT_MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MiB
export const HEADER_INSPECTION_BYTES = 64 * 1024; // 64 KiB

const EICAR_SIGNATURE =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export const BLOCKED_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".xhtml",
  ".shtml",
  ".mhtml",
  ".mht",
  ".svgz",
  ".xsl",
  ".xslt",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".jsx",
  ".php",
  ".phtml",
  ".jsp",
  ".asp",
  ".aspx",
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".sh",
  ".bash",
  ".ps1",
  ".vbs",
  ".vbe",
  ".com",
  ".msi",
  ".scr",
  ".jar",
  ".swf",
  ".cgi",
  ".pl",
  ".rb",
]);

export const BLOCKED_MIME_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "application/javascript",
  "text/javascript",
  "application/x-javascript",
  "application/x-msdownload",
  "application/x-dosexec",
  "application/x-executable",
  "application/x-sh",
  "application/x-csh",
  "application/x-httpd-php",
  "application/java-archive",
]);

export const ALLOWED_MIME_BY_EXTENSION = new Map<string, readonly string[]>([
  [".pdf", ["application/pdf"]],
  [".png", ["image/png"]],
  [".jpg", ["image/jpeg"]],
  [".jpeg", ["image/jpeg"]],
  [".gif", ["image/gif"]],
  [".webp", ["image/webp"]],
  [".svg", ["image/svg+xml"]],
  [
    ".csv",
    ["text/csv", "text/plain", "application/csv", "application/vnd.ms-excel"],
  ],
  [".tsv", ["text/tab-separated-values", "text/plain"]],
  [".txt", ["text/plain"]],
  [".json", ["application/json", "text/json", "text/plain"]],
  [
    ".dwg",
    [
      "application/acad",
      "application/x-acad",
      "image/vnd.dwg",
      "application/octet-stream",
    ],
  ],
  [
    ".dxf",
    [
      "application/dxf",
      "image/vnd.dxf",
      "text/plain",
      "application/octet-stream",
    ],
  ],
  [
    ".ifc",
    [
      "application/x-step",
      "application/step",
      "text/plain",
      "application/octet-stream",
    ],
  ],
  [".glb", ["model/gltf-binary", "application/octet-stream"]],
  [
    ".gltf",
    [
      "model/gltf+json",
      "application/json",
      "text/plain",
      "application/octet-stream",
    ],
  ],
  [".doc", ["application/msword"]],
  [
    ".docx",
    [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/zip",
    ],
  ],
  [".xls", ["application/vnd.ms-excel"]],
  [
    ".xlsx",
    [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/zip",
    ],
  ],
  [".ppt", ["application/vnd.ms-powerpoint"]],
  [
    ".pptx",
    [
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/zip",
    ],
  ],
  [".mp4", ["video/mp4"]],
  [".mov", ["video/quicktime"]],
  [".zip", ["application/zip", "application/x-zip-compressed"]],
  [".gz", ["application/gzip", "application/x-gzip"]],
  [".tar", ["application/x-tar"]],
]);

export class UploadSecurityError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "UploadSecurityError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function sendUploadSecurityError(
  reply: FastifyReply,
  err: UploadSecurityError,
) {
  return reply.status(err.statusCode).send({
    success: false,
    error: {
      code: err.code,
      message: err.message,
    },
  });
}

export function normalizeContentType(contentType?: string): string {
  if (!contentType) {
    return "application/octet-stream";
  }
  const semiIndex = contentType.indexOf(";");
  const base = semiIndex === -1 ? contentType : contentType.slice(0, semiIndex);
  return base.trim().toLowerCase() || "application/octet-stream";
}

function startsWithBytes(
  buffer: Buffer,
  signature: number[],
  offset = 0,
): boolean {
  if (buffer.length < offset + signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer.at(offset + i) !== signature.at(i)) {
      return false;
    }
  }
  return true;
}

function stripLeadingBomAndWhitespace(
  buffer: Buffer,
  maxOffset = buffer.length,
): Buffer {
  let offset = 0;
  if (
    buffer.length >= 3 &&
    buffer.at(0) === 0xef &&
    buffer.at(1) === 0xbb &&
    buffer.at(2) === 0xbf
  ) {
    offset = 3;
  }
  const limit = Math.min(buffer.length, maxOffset);
  while (offset < limit) {
    const byte = buffer.at(offset);
    if (byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d) {
      offset += 1;
    } else {
      break;
    }
  }
  return offset === 0 ? buffer : buffer.subarray(offset);
}

/**
 * Detects dangerous executable headers (PE/MZ, ELF, Mach-O, shell shebangs)
 * and active web script payloads (HTML, inline script tags) regardless of filename.
 */
export function hasDangerousExecutableOrHtmlSignature(
  head: Buffer,
): string | null {
  if (head.length === 0) {
    return null;
  }

  // Windows PE / DOS executable (MZ)
  if (startsWithBytes(head, [0x4d, 0x5a])) {
    return "Windows executable (PE/MZ) signature detected";
  }

  // Linux ELF executable
  if (startsWithBytes(head, [0x7f, 0x45, 0x4c, 0x46])) {
    return "ELF executable binary signature detected";
  }

  // Mach-O executables and universal binaries
  if (
    startsWithBytes(head, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(head, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(head, [0xce, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(head, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(head, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    return "Mach-O executable signature detected";
  }

  // Script shebang (#!)
  if (startsWithBytes(head, [0x23, 0x21])) {
    return "Executable script shebang signature detected";
  }

  const trimmedText = stripLeadingBomAndWhitespace(head)
    .toString("utf8")
    .toLowerCase();

  if (
    trimmedText.startsWith("<!doctype html") ||
    trimmedText.startsWith("<html") ||
    trimmedText.startsWith("<?php") ||
    /<script[\s>]/i.test(trimmedText)
  ) {
    return "Disallowed active HTML/script signature detected";
  }

  return null;
}

/**
 * Inspects SVG content for active scripts, event handlers, foreignObject, or dangerous URI schemes.
 */
export function hasActiveSvgPayload(content: Buffer): boolean {
  const text = content.toString("utf8");
  const dangerousSvgPatterns = [
    /<\s*script\b/i,
    /\bon[a-z]+\s*=/i,
    /javascript\s*:/i,
    /vbscript\s*:/i,
    /data\s*:\s*text\/html/i,
    /data\s*:\s*image\/svg\+xml/i,
    /data\s*:\s*application\/xhtml\+xml/i,
    /attributeName\s*=\s*["']\s*(?:on[a-z]+|href)\b/i,
    /<!\s*entity\b/i,
    /<\s*foreignObject\b/i,
    /<\s*iframe\b/i,
    /<\s*embed\b/i,
    /<\s*object\b/i,
  ];
  return dangerousSvgPatterns.some((pattern) => pattern.test(text));
}

function isZipSignature(head: Buffer): boolean {
  return (
    startsWithBytes(head, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWithBytes(head, [0x50, 0x4b, 0x05, 0x06]) ||
    startsWithBytes(head, [0x50, 0x4b, 0x07, 0x08])
  );
}

function isOle2Signature(head: Buffer): boolean {
  return startsWithBytes(
    head,
    [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
  );
}

function isIsoBmffVideoSignature(head: Buffer): boolean {
  if (head.length < 12) {
    return false;
  }
  const boxType = head.subarray(4, 8).toString("ascii");
  return (
    boxType === "ftyp" ||
    boxType === "moov" ||
    boxType === "mdat" ||
    boxType === "wide" ||
    boxType === "free" ||
    boxType === "skip" ||
    boxType === "pnot"
  );
}

function isLikelyPlainText(head: Buffer): boolean {
  for (let i = 0; i < head.length; i += 1) {
    if (head.at(i) === 0x00) {
      return false;
    }
  }
  return true;
}

/**
 * Verifies file extension + MIME allowlist and ensures actual magic bytes match.
 */
export function validateFileSignatureAndType(params: {
  filename: string;
  contentType?: string;
  headerBuffer: Buffer;
}): string {
  const { filename, contentType, headerBuffer } = params;
  const ext = path.extname(filename).toLowerCase();
  const normalizedMime = normalizeContentType(contentType);

  if (
    !ext ||
    BLOCKED_EXTENSIONS.has(ext) ||
    BLOCKED_MIME_TYPES.has(normalizedMime)
  ) {
    throw new UploadSecurityError(
      "UNSUPPORTED_FILE_TYPE",
      `File type "${ext || normalizedMime}" is not permitted for upload`,
      400,
    );
  }

  const allowedMimes = ALLOWED_MIME_BY_EXTENSION.get(ext);
  if (!allowedMimes) {
    throw new UploadSecurityError(
      "UNSUPPORTED_FILE_TYPE",
      `File extension "${ext}" is not in the permitted upload allowlist`,
      400,
    );
  }

  if (
    normalizedMime !== "application/octet-stream" &&
    !allowedMimes.includes(normalizedMime)
  ) {
    throw new UploadSecurityError(
      "MIME_TYPE_MISMATCH",
      `Content-Type "${normalizedMime}" does not match file extension "${ext}"`,
      400,
    );
  }

  if (headerBuffer.length === 0) {
    throw new UploadSecurityError(
      "EMPTY_FILE",
      "Empty file uploads are not permitted",
      400,
    );
  }

  const dangerousReason = hasDangerousExecutableOrHtmlSignature(headerBuffer);
  if (dangerousReason) {
    throw new UploadSecurityError(
      "DISALLOWED_FILE_SIGNATURE",
      dangerousReason,
      400,
    );
  }

  const trimmedHead = stripLeadingBomAndWhitespace(headerBuffer);

  switch (ext) {
    case ".pdf": {
      if (!trimmedHead.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match PDF magic bytes (%PDF-)",
          400,
        );
      }
      break;
    }
    case ".png": {
      if (
        !startsWithBytes(
          headerBuffer,
          [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        )
      ) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match PNG magic bytes",
          400,
        );
      }
      break;
    }
    case ".jpg":
    case ".jpeg": {
      if (!startsWithBytes(headerBuffer, [0xff, 0xd8, 0xff])) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match JPEG magic bytes",
          400,
        );
      }
      break;
    }
    case ".gif": {
      const sig = headerBuffer.subarray(0, 6).toString("ascii");
      if (sig !== "GIF87a" && sig !== "GIF89a") {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match GIF magic bytes",
          400,
        );
      }
      break;
    }
    case ".webp": {
      if (
        headerBuffer.length < 12 ||
        headerBuffer.subarray(0, 4).toString("ascii") !== "RIFF" ||
        headerBuffer.subarray(8, 12).toString("ascii") !== "WEBP"
      ) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match WEBP magic bytes",
          400,
        );
      }
      break;
    }
    case ".svg": {
      const svgText = trimmedHead.toString("utf8").toLowerCase();
      if (!svgText.includes("<svg")) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded SVG file does not contain a valid <svg> root element",
          400,
        );
      }
      if (hasActiveSvgPayload(headerBuffer)) {
        throw new UploadSecurityError(
          "DISALLOWED_FILE_SIGNATURE",
          "SVG uploads containing active scripts, event handlers, or embedded objects are forbidden",
          400,
        );
      }
      break;
    }
    case ".zip":
    case ".docx":
    case ".xlsx":
    case ".pptx": {
      if (!isZipSignature(headerBuffer)) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          `Uploaded file content does not match ${ext} archive magic bytes`,
          400,
        );
      }
      break;
    }
    case ".doc":
    case ".xls":
    case ".ppt": {
      if (!isOle2Signature(headerBuffer) && !isZipSignature(headerBuffer)) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          `Uploaded file content does not match ${ext} document magic bytes`,
          400,
        );
      }
      break;
    }
    case ".gz": {
      if (!startsWithBytes(headerBuffer, [0x1f, 0x8b])) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match GZIP magic bytes",
          400,
        );
      }
      break;
    }
    case ".mp4":
    case ".mov": {
      if (!isIsoBmffVideoSignature(headerBuffer)) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          `Uploaded file content does not match ${ext} video container signature`,
          400,
        );
      }
      break;
    }
    case ".dwg": {
      const headerStr = headerBuffer.subarray(0, 4).toString("ascii");
      if (!headerStr.startsWith("AC10")) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match DWG magic bytes (AC10)",
          400,
        );
      }
      break;
    }
    case ".txt":
    case ".csv":
    case ".tsv":
    case ".json":
    case ".dxf":
    case ".ifc": {
      if (!isLikelyPlainText(headerBuffer)) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          `Binary NUL bytes are not allowed in text/CAD upload "${ext}"`,
          400,
        );
      }
      break;
    }
    case ".tar": {
      // POSIX ustar magic sits at offset 257 when files are >= 265 bytes
      if (
        headerBuffer.length >= 265 &&
        headerBuffer.subarray(257, 262).toString("ascii") !== "ustar"
      ) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match TAR ustar signature",
          400,
        );
      }
      break;
    }
    case ".glb": {
      if (
        headerBuffer.length < 12 ||
        headerBuffer.subarray(0, 4).toString("ascii") !== "glTF"
      ) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded file content does not match binary glTF (.glb) magic bytes",
          400,
        );
      }
      break;
    }
    case ".gltf": {
      if (
        !isLikelyPlainText(headerBuffer) ||
        !trimmedHead.toString("utf8").startsWith("{")
      ) {
        throw new UploadSecurityError(
          "INVALID_FILE_SIGNATURE",
          "Uploaded glTF file does not start with a valid JSON object",
          400,
        );
      }
      break;
    }
  }

  return allowedMimes[0] ?? normalizedMime;
}

function getStorageSecuritySettings() {
  const exportedKeys = new Set(Object.keys(pillarConfig));
  const cfg = pillarConfig as {
    appConfig?: { limits?: { maxStorageMb?: number } };
    storageSecurityConfig?: {
      maxStorageMb?: number;
      clamavHost?: string;
      clamavPort?: number;
      malwareScanFailClosed?: boolean;
    };
  };
  const appCfg = exportedKeys.has("appConfig") ? cfg.appConfig : undefined;
  const secCfg = exportedKeys.has("storageSecurityConfig")
    ? cfg.storageSecurityConfig
    : undefined;
  return {
    maxStorageMb: appCfg?.limits?.maxStorageMb ?? secCfg?.maxStorageMb ?? 10240,
    clamavHost: secCfg?.clamavHost,
    clamavPort: secCfg?.clamavPort ?? 3310,
    malwareScanFailClosed: secCfg?.malwareScanFailClosed ?? false,
  };
}

/**
 * Scans payload chunk against ClamAV TCP `zINSTREAM` when configured, plus EICAR signature detection.
 */
export async function scanBufferForMalware(buffer: Buffer): Promise<void> {
  if (buffer.includes(EICAR_SIGNATURE)) {
    throw new UploadSecurityError(
      "MALWARE_DETECTED",
      "Upload rejected: malware signature detected",
      422,
    );
  }

  const settings = getStorageSecuritySettings();
  const host = settings.clamavHost;
  if (!host) {
    return;
  }

  const port = settings.clamavPort;

  try {
    const scanResponse = await new Promise<string>((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      const chunks: Buffer[] = [];
      let settled = false;

      socket.setTimeout(10_000, () => {
        if (!settled) {
          settled = true;
          socket.destroy();
          reject(new Error("ClamAV scan timeout"));
        }
      });

      socket.on("error", (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      socket.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
      });

      socket.on("end", () => {
        if (!settled) {
          settled = true;
          resolve(
            Buffer.concat(chunks).toString("utf8").replaceAll("\0", "").trim(),
          );
        }
      });

      socket.on("connect", () => {
        socket.write("zINSTREAM\0");
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(buffer.length, 0);
        socket.write(lenBuf);
        if (buffer.length > 0) {
          socket.write(buffer);
        }
        const endBuf = Buffer.alloc(4, 0);
        socket.end(endBuf);
      });
    });

    if (scanResponse.includes("FOUND")) {
      throw new UploadSecurityError(
        "MALWARE_DETECTED",
        "Upload rejected by malware scanner",
        422,
      );
    }
  } catch (err) {
    if (err instanceof UploadSecurityError) {
      throw err;
    }
    logger.warn(
      { err, host, port },
      "[UploadSecurity] Malware scanner unreachable",
    );
    if (settings.malwareScanFailClosed) {
      throw new UploadSecurityError(
        "MALWARE_SCAN_UNAVAILABLE",
        "Upload blocked because malware scanner is unavailable",
        503,
      );
    }
  }
}

/**
 * Returns total active storage bytes used by a tenant (sum of DocumentVersion sizes or Document sizes).
 */
export async function getTenantStorageUsageBytes(
  tenantId: string,
): Promise<number> {
  let totalBytes = 0;

  try {
    let docBytesRecorded = false;
    if (
      prisma.documentVersion &&
      typeof prisma.documentVersion.aggregate === "function"
    ) {
      const versionAgg = await prisma.documentVersion.aggregate({
        where: {
          tenantId,
          deletedAt: null,
          document: { deletedAt: null },
        },
        _sum: { sizeBytes: true },
      });
      const versionSum = versionAgg?._sum?.sizeBytes;
      if (versionSum !== null && versionSum !== undefined) {
        totalBytes += Number(versionSum);
        docBytesRecorded = true;
      }
    }

    if (
      !docBytesRecorded &&
      prisma.document &&
      typeof prisma.document.aggregate === "function"
    ) {
      const docAgg = await prisma.document.aggregate({
        where: { tenantId, deletedAt: null },
        _sum: { sizeBytes: true },
      });
      const docSum = docAgg?._sum?.sizeBytes;
      if (docSum !== null && docSum !== undefined) {
        totalBytes += Number(docSum);
      }
    }

    if (
      prisma.rFIAttachment &&
      typeof prisma.rFIAttachment.aggregate === "function"
    ) {
      const rfiAgg = await prisma.rFIAttachment.aggregate({
        where: { tenantId, deletedAt: null },
        _sum: { fileSize: true },
      });
      const rfiSum = rfiAgg?._sum?.fileSize;
      if (rfiSum !== null && rfiSum !== undefined) {
        totalBytes += Number(rfiSum);
      }
    }

    if (
      prisma.submittalAttachment &&
      typeof prisma.submittalAttachment.aggregate === "function"
    ) {
      const subAgg = await prisma.submittalAttachment.aggregate({
        where: { tenantId, deletedAt: null },
        _sum: { fileSize: true },
      });
      const subSum = subAgg?._sum?.fileSize;
      if (subSum !== null && subSum !== undefined) {
        totalBytes += Number(subSum);
      }
    }
  } catch (err) {
    logger.warn(
      { err, tenantId },
      "[UploadSecurity] Failed to query tenant storage usage",
    );
  }
  return totalBytes;
}

/**
 * Computes remaining tenant storage quota in bytes based on `appConfig.limits.maxStorageMb`.
 * Throws `UploadSecurityError` (413) if current usage or incoming `declaredSizeBytes` exceeds quota.
 */
export async function assertTenantStorageQuota(
  tenantId: string,
  declaredSizeBytes?: number,
): Promise<{
  maxQuotaBytes: number;
  usedBytes: number;
  remainingBytes: number;
}> {
  const { maxStorageMb } = getStorageSecuritySettings();
  const maxQuotaBytes = maxStorageMb * 1024 * 1024;
  const usedBytes = await getTenantStorageUsageBytes(tenantId);
  const remainingBytes = Math.max(0, maxQuotaBytes - usedBytes);

  if (
    usedBytes >= maxQuotaBytes ||
    (declaredSizeBytes !== undefined &&
      Number.isFinite(declaredSizeBytes) &&
      declaredSizeBytes > remainingBytes)
  ) {
    throw new UploadSecurityError(
      "STORAGE_QUOTA_EXCEEDED",
      `Tenant storage quota (${maxStorageMb} MB) exceeded`,
      413,
    );
  }

  return { maxQuotaBytes, usedBytes, remainingBytes };
}

/**
 * Peeks the initial chunks of a stream (`HEADER_INSPECTION_BYTES`), validates MIME/magic bytes,
 * runs malware scanning, enforces byte caps (`maxFileBytes` and tenant quota), and returns a
 * replayable Readable stream preserving all bytes cleanly for downstream storage streaming.
 */
export async function prepareValidatedUploadStream(params: {
  stream: Readable;
  filename: string;
  contentType?: string;
  tenantId?: string;
  declaredSizeBytes?: number;
  maxFileBytes?: number;
}): Promise<{ validatedStream: Readable; resolvedMimeType: string }> {
  const {
    stream,
    filename,
    contentType,
    tenantId,
    declaredSizeBytes,
    maxFileBytes = DEFAULT_MAX_FILE_SIZE_BYTES,
  } = params;

  const { maxStorageMb } = getStorageSecuritySettings();
  let streamByteCap = maxFileBytes;
  if (tenantId) {
    const quota = await assertTenantStorageQuota(tenantId, declaredSizeBytes);
    streamByteCap = Math.min(maxFileBytes, quota.remainingBytes);
  }

  if (
    declaredSizeBytes !== undefined &&
    Number.isFinite(declaredSizeBytes) &&
    declaredSizeBytes > maxFileBytes
  ) {
    throw new UploadSecurityError(
      "FILE_TOO_LARGE",
      `Upload exceeds maximum allowed file size of ${Math.round(maxFileBytes / (1024 * 1024))} MB`,
      413,
    );
  }

  const iterator = stream[Symbol.asyncIterator]();
  const initialChunks: Buffer[] = [];
  let initialBytes = 0;

  while (initialBytes < HEADER_INSPECTION_BYTES) {
    const step = await iterator.next();
    if (step.done) {
      break;
    }
    const buf = Buffer.isBuffer(step.value)
      ? step.value
      : Buffer.from(step.value as Uint8Array);
    if (buf.length === 0) {
      continue;
    }
    initialChunks.push(buf);
    initialBytes += buf.length;

    if (initialBytes > streamByteCap) {
      await iterator.return?.().catch(() => undefined);
      throw new UploadSecurityError(
        tenantId && streamByteCap < maxFileBytes
          ? "STORAGE_QUOTA_EXCEEDED"
          : "FILE_TOO_LARGE",
        tenantId && streamByteCap < maxFileBytes
          ? `Tenant storage quota (${maxStorageMb} MB) exceeded`
          : "Upload exceeds maximum allowed file size",
        413,
      );
    }
  }

  const headerBuffer =
    initialChunks.length === 0
      ? Buffer.alloc(0)
      : initialChunks.length === 1 && initialChunks[0]
        ? initialChunks[0]
        : Buffer.concat(initialChunks, initialBytes);

  const resolvedMimeType = validateFileSignatureAndType({
    filename,
    contentType,
    headerBuffer,
  });

  await scanBufferForMalware(headerBuffer);

  // Reconstruct stream starting from initialChunks and streaming remainder with live byte/malware checks
  async function* replayAndPull() {
    for (const chunk of initialChunks) {
      yield chunk;
    }
    while (true) {
      const step = await iterator.next();
      if (step.done) {
        break;
      }
      const chunk = Buffer.isBuffer(step.value)
        ? step.value
        : Buffer.from(step.value as Uint8Array);
      if (chunk.length > 0) {
        yield chunk;
      }
    }
  }

  const replayed = Readable.from(replayAndPull());
  const isSvg = path.extname(filename).toLowerCase() === ".svg";
  const OVERLAP_BYTES = 256;
  let seenBytes = 0;
  let tailBuffer: Buffer = Buffer.alloc(0);

  const guardTransform = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      seenBytes += chunk.length;
      if (seenBytes > streamByteCap) {
        callback(
          new UploadSecurityError(
            tenantId && streamByteCap < maxFileBytes
              ? "STORAGE_QUOTA_EXCEEDED"
              : "FILE_TOO_LARGE",
            tenantId && streamByteCap < maxFileBytes
              ? `Tenant storage quota (${maxStorageMb} MB) exceeded`
              : "Upload exceeds maximum allowed file size",
            413,
          ),
        );
        return;
      }

      const scanBuffer =
        tailBuffer.length > 0 ? Buffer.concat([tailBuffer, chunk]) : chunk;

      if (scanBuffer.includes(EICAR_SIGNATURE)) {
        callback(
          new UploadSecurityError(
            "MALWARE_DETECTED",
            "Upload rejected: malware signature detected",
            422,
          ),
        );
        return;
      }

      if (isSvg && hasActiveSvgPayload(scanBuffer)) {
        callback(
          new UploadSecurityError(
            "DISALLOWED_FILE_SIGNATURE",
            "SVG uploads containing active scripts or event handlers are forbidden",
            400,
          ),
        );
        return;
      }

      tailBuffer =
        scanBuffer.length > OVERLAP_BYTES
          ? scanBuffer.subarray(scanBuffer.length - OVERLAP_BYTES)
          : scanBuffer;

      callback(null, chunk);
    },
  });

  replayed.on("error", (err) => {
    guardTransform.destroy(err);
  });

  return {
    validatedStream: replayed.pipe(guardTransform),
    resolvedMimeType,
  };
}
