import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform, type Readable } from "node:stream";
import {
  S3Client,
  PutObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import * as pillarConfig from "@pillar/config";

export const S3_MULTIPART_PART_SIZE = 5 * 1024 * 1024; // 5 MiB (S3 minimum part size)

const DANGEROUS_S3_INLINE_EXTENSIONS = new Set([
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

function resolveS3ContentDisposition(
  key: string,
  explicitDisposition?: string,
): string | undefined {
  if (explicitDisposition) {
    return explicitDisposition;
  }
  const ext = path.extname(key).toLowerCase();
  if (DANGEROUS_S3_INLINE_EXTENSIONS.has(ext)) {
    const filename = path.basename(key);
    return `attachment; filename="${encodeURIComponent(filename)}"`;
  }
  return undefined;
}

export interface StorageSignatureScope {
  scope: "portal";
  portalType: "client" | "customer" | "subcontractor";
  portalSubject: string;
}

const UPLOADS_BASE_DIR =
  process.env.UPLOADS_DIR || path.join(process.cwd(), "uploads");

export interface StorageConfig {
  driver?: "s3" | "local" | "auto";
  baseDir?: string;
  bucket?: string;
  region?: string;
  endpoint?: string;
  forcePathStyle?: boolean;
  accessKeyId?: string;
  secretAccessKey?: string;
  sseMode?: "AES256" | "aws:kms";
  kmsKeyId?: string;
  signingSecret?: string;
}

export class StorageService {
  private baseDir: string;
  private bucket: string;
  private region: string;
  private endpoint?: string;
  private forcePathStyle: boolean;
  private sseMode?: "AES256" | "aws:kms";
  private kmsKeyId?: string;
  private driver: "s3" | "local";
  private s3Client: S3Client | null = null;
  private signingSecret: string;

  constructor(config?: StorageConfig) {
    this.baseDir = config?.baseDir || UPLOADS_BASE_DIR;
    const exportedKeys = new Set(Object.keys(pillarConfig));
    const configRecord = pillarConfig as {
      authConfig?: { jwtSecret?: string };
      storageSecurityConfig?: { signingSecret?: string };
    };
    const configuredSecret = exportedKeys.has("storageSecurityConfig")
      ? configRecord.storageSecurityConfig?.signingSecret
      : undefined;
    const jwtSecret = exportedKeys.has("authConfig")
      ? configRecord.authConfig?.jwtSecret
      : undefined;
    this.signingSecret =
      config?.signingSecret ||
      configuredSecret ||
      process.env.STORAGE_SIGNING_SECRET ||
      (jwtSecret
        ? crypto
            .createHmac("sha256", jwtSecret)
            .update("pillar-storage-signing-key")
            .digest("hex")
        : "pillar-storage-secret-key-minimum-32-chars");
    const explicitBucket =
      config?.bucket || process.env.S3_BUCKET || process.env.AWS_S3_BUCKET;
    this.bucket = explicitBucket || "pillar-storage";
    this.region =
      config?.region ||
      process.env.S3_REGION ||
      process.env.AWS_REGION ||
      "us-east-1";
    this.endpoint = config?.endpoint || process.env.S3_ENDPOINT || undefined;

    const envForcePathStyle =
      process.env.S3_FORCE_PATH_STYLE === "true" ||
      Boolean(process.env.S3_ENDPOINT);
    this.forcePathStyle = config?.forcePathStyle ?? envForcePathStyle;

    this.kmsKeyId = config?.kmsKeyId || process.env.S3_KMS_KEY_ID || undefined;
    const rawSseMode =
      config?.sseMode ||
      (process.env.S3_SSE_MODE as "AES256" | "aws:kms" | undefined);
    this.sseMode = rawSseMode || (this.kmsKeyId ? "aws:kms" : undefined);

    const accessKeyId =
      config?.accessKeyId ||
      process.env.AWS_ACCESS_KEY_ID ||
      process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey =
      config?.secretAccessKey ||
      process.env.AWS_SECRET_ACCESS_KEY ||
      process.env.S3_SECRET_ACCESS_KEY;

    // Driver selection & production durability enforcement [REL-02]
    const isProdOrStaging =
      process.env.NODE_ENV === "production" ||
      process.env.NODE_ENV === "staging";
    const requestedDriver =
      config?.driver ||
      (process.env.STORAGE_DRIVER as "s3" | "local" | "auto") ||
      "auto";

    if (requestedDriver === "local") {
      if (isProdOrStaging) {
        throw new Error(
          "REL-02: Volatile local filesystem storage driver is forbidden in production/staging; configure STORAGE_DRIVER=s3 and S3_BUCKET.",
        );
      }
      this.driver = "local";
    } else if (requestedDriver === "s3") {
      if (isProdOrStaging && !explicitBucket) {
        throw new Error(
          "REL-02: S3_BUCKET (or AWS_S3_BUCKET) must be configured when STORAGE_DRIVER=s3 in production/staging.",
        );
      }
      this.driver = "s3";
    } else {
      // Auto: in production/staging require S3 bucket and select S3 (supports IAM roles);
      // in dev/test select S3 if credentials or custom endpoint + bucket are present.
      const hasCredentials = Boolean(accessKeyId && secretAccessKey);
      const hasEndpoint = Boolean(this.endpoint);
      const hasBucket = Boolean(explicitBucket);

      if (isProdOrStaging) {
        if (!hasBucket) {
          throw new Error(
            "REL-02: Durable S3 object storage (S3_BUCKET or AWS_S3_BUCKET) is required in production/staging; volatile local disk fallback is disabled.",
          );
        }
        this.driver = "s3";
      } else {
        this.driver =
          (hasCredentials || hasEndpoint) && hasBucket ? "s3" : "local";
      }
    }

    if (this.driver === "s3") {
      this.s3Client = new S3Client({
        region: this.region,
        endpoint: this.endpoint,
        forcePathStyle: this.forcePathStyle,
        credentials:
          accessKeyId && secretAccessKey
            ? {
                accessKeyId,
                secretAccessKey,
              }
            : undefined,
      });
    } else {
      this.ensureDirectoryExists(this.baseDir);
    }
  }

  getDriver(): "s3" | "local" {
    return this.driver;
  }

  getBaseDir(): string {
    return this.baseDir;
  }

  getBucket(): string {
    return this.bucket;
  }

  getS3Client(): S3Client | null {
    return this.s3Client;
  }

  private getSseParams(): {
    ServerSideEncryption?: "AES256" | "aws:kms";
    SSEKMSKeyId?: string;
  } {
    if (!this.sseMode) {
      return {};
    }
    return {
      ServerSideEncryption: this.sseMode,
      ...(this.sseMode === "aws:kms" && this.kmsKeyId
        ? { SSEKMSKeyId: this.kmsKeyId }
        : {}),
    };
  }

  /**
   * Asserts that a relative path stays securely within baseDir and cannot escape via traversal
   */
  assertSafePath(relativePath: string): string {
    const cleanKey = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
    if (cleanKey.includes("\0")) {
      throw new Error(
        "INVALID_PATH: Null bytes are not allowed in storage path",
      );
    }
    const resolvedBase = path.resolve(this.baseDir);
    const resolvedPath = path.resolve(this.baseDir, cleanKey);
    if (
      !resolvedPath.startsWith(resolvedBase + path.sep) &&
      resolvedPath !== resolvedBase
    ) {
      throw new Error(
        `INVALID_PATH: Path traversal attempt detected: ${relativePath}`,
      );
    }
    return resolvedPath;
  }

  private ensureDirectoryExists(dirPath: string) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * Streams an arbitrary-size Readable directly to S3 without buffering the full file in RAM.
   * Uses a single PutObjectCommand for payloads under 5 MiB and bounded 5 MiB multipart
   * parts (with AbortMultipartUpload cleanup on failure) for larger streams.
   */
  private async uploadStreamToS3(
    key: string,
    stream: Readable,
    contentType: string,
  ): Promise<number> {
    const client = this.s3Client;
    if (!client) {
      throw new Error("S3 client not initialized");
    }

    let uploadId: string | undefined;
    const completedParts: Array<{ ETag?: string; PartNumber: number }> = [];
    let partNumber = 1;
    let totalBytes = 0;

    let bufferedChunks: Buffer[] = [];
    let bufferedBytes = 0;

    const flushPart = async (partBuffer: Buffer) => {
      if (!uploadId) {
        const createRes = await client.send(
          new CreateMultipartUploadCommand({
            Bucket: this.bucket,
            Key: key,
            ContentType: contentType,
            ...this.getSseParams(),
          }),
        );
        uploadId = createRes.UploadId;
        if (!uploadId) {
          throw new Error("S3 CreateMultipartUpload did not return UploadId");
        }
      }

      const currentPart = partNumber++;
      const uploadRes = await client.send(
        new UploadPartCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
          PartNumber: currentPart,
          Body: partBuffer,
          ContentLength: partBuffer.length,
        }),
      );
      completedParts.push({
        ETag: uploadRes.ETag,
        PartNumber: currentPart,
      });
    };

    try {
      for await (const rawChunk of stream) {
        const chunk = Buffer.isBuffer(rawChunk)
          ? rawChunk
          : Buffer.from(rawChunk);
        if (chunk.length === 0) continue;

        let offset = 0;
        while (offset < chunk.length) {
          const remainingForPart = S3_MULTIPART_PART_SIZE - bufferedBytes;
          const sliceEnd = Math.min(chunk.length, offset + remainingForPart);
          const slice =
            offset === 0 && sliceEnd === chunk.length
              ? chunk
              : chunk.subarray(offset, sliceEnd);

          bufferedChunks.push(slice);
          bufferedBytes += slice.length;
          totalBytes += slice.length;
          offset = sliceEnd;

          if (bufferedBytes >= S3_MULTIPART_PART_SIZE) {
            const firstChunk = bufferedChunks[0];
            const partBuffer =
              bufferedChunks.length === 1 && firstChunk
                ? firstChunk
                : Buffer.concat(bufferedChunks, bufferedBytes);
            bufferedChunks = [];
            bufferedBytes = 0;
            await flushPart(partBuffer);
          }
        }
      }

      // Small upload (< 5 MiB): send directly via PutObjectCommand without multipart overhead
      if (!uploadId) {
        const firstChunk = bufferedChunks[0];
        const singleBody =
          bufferedChunks.length === 0
            ? Buffer.alloc(0)
            : bufferedChunks.length === 1 && firstChunk
              ? firstChunk
              : Buffer.concat(bufferedChunks, bufferedBytes);
        bufferedChunks = [];

        await client.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: singleBody,
            ContentLength: singleBody.length,
            ContentType: contentType,
            ...this.getSseParams(),
          }),
        );
        return totalBytes;
      }

      if (bufferedBytes > 0) {
        const firstChunk = bufferedChunks[0];
        const finalPart =
          bufferedChunks.length === 1 && firstChunk
            ? firstChunk
            : Buffer.concat(bufferedChunks, bufferedBytes);
        bufferedChunks = [];
        bufferedBytes = 0;
        await flushPart(finalPart);
      }

      await client.send(
        new CompleteMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: { Parts: completedParts },
        }),
      );

      return totalBytes;
    } catch (err) {
      if (uploadId) {
        await client
          .send(
            new AbortMultipartUploadCommand({
              Bucket: this.bucket,
              Key: key,
              UploadId: uploadId,
            }),
          )
          .catch(() => undefined);
      }
      throw err;
    }
  }

  /**
   * Streams a Readable directly to local disk with backpressure and byte counting.
   */
  private async saveStreamToDisk(
    fullPath: string,
    stream: Readable,
  ): Promise<number> {
    this.ensureDirectoryExists(path.dirname(fullPath));

    let bytesWritten = 0;
    const byteCounter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytesWritten += chunk.length;
        callback(null, chunk);
      },
    });

    const writeStream = fs.createWriteStream(fullPath);
    try {
      await pipeline(stream, byteCounter, writeStream);
      return bytesWritten;
    } catch (err) {
      await fs.promises.unlink(fullPath).catch(() => undefined);
      throw err;
    }
  }

  /**
   * Save a readable file stream to S3/MinIO or local storage
   */
  async saveFile(params: {
    tenantId: string;
    projectId: string;
    documentId: string;
    versionNumber: number;
    fileName: string;
    stream: Readable;
    mimeType?: string;
  }): Promise<{ storagePath: string; sizeBytes: number }> {
    const {
      tenantId,
      projectId,
      documentId,
      versionNumber,
      fileName,
      stream,
      mimeType,
    } = params;

    // Sanitize fileName to prevent directory traversal
    const safeFileName = path
      .basename(fileName)
      .replace(/[^a-zA-Z0-9_.-]/g, "_");

    // Unified storage key format: {tenantId}/{projectId}/{documentId}/v{version}_{fileName}
    const relativePath = path
      .join(
        tenantId,
        projectId,
        documentId,
        `v${versionNumber}_${safeFileName}`,
      )
      .replace(/\\/g, "/");

    if (this.driver === "s3" && this.s3Client) {
      const sizeBytes = await this.uploadStreamToS3(
        relativePath,
        stream,
        mimeType || "application/octet-stream",
      );
      return {
        storagePath: relativePath,
        sizeBytes,
      };
    }

    const fullPath = this.assertSafePath(relativePath);
    const sizeBytes = await this.saveStreamToDisk(fullPath, stream);

    return {
      storagePath: relativePath,
      sizeBytes,
    };
  }

  /**
   * Save an arbitrary readable stream directly to a relative storage path (for local uploads)
   */
  async saveStream(
    relativePath: string,
    stream: Readable,
    mimeType = "application/octet-stream",
  ): Promise<{ storagePath: string; sizeBytes: number }> {
    const normalizedKey = relativePath.replace(/\\/g, "/");
    const fullPath = this.assertSafePath(normalizedKey);

    if (this.driver === "s3" && this.s3Client) {
      const sizeBytes = await this.uploadStreamToS3(
        normalizedKey,
        stream,
        mimeType,
      );
      return {
        storagePath: normalizedKey,
        sizeBytes,
      };
    }

    const sizeBytes = await this.saveStreamToDisk(fullPath, stream);

    return {
      storagePath: normalizedKey,
      sizeBytes,
    };
  }

  /**
   * Get metadata and stat information for a stored file
   */
  async getFileMetadata(relativePath: string): Promise<{
    sizeBytes: number;
    lastModified?: Date;
    mimeType?: string;
  }> {
    const normalizedKey = relativePath.replace(/\\/g, "/");
    const fullPath = this.assertSafePath(normalizedKey);

    if (this.driver === "s3" && this.s3Client) {
      const response = await this.s3Client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: normalizedKey,
        }),
      );
      return {
        sizeBytes: response.ContentLength || 0,
        lastModified: response.LastModified,
        mimeType: response.ContentType,
      };
    }

    if (!fs.existsSync(fullPath)) {
      throw new Error(`FILE_NOT_FOUND: ${relativePath}`);
    }
    const stat = await fs.promises.stat(fullPath);
    return {
      sizeBytes: stat.size,
      lastModified: stat.mtime,
    };
  }

  /**
   * Get a readable stream for a stored file
   */
  async getFileStream(relativePath: string): Promise<Readable> {
    const normalizedKey = relativePath.replace(/\\/g, "/");
    const fullPath = this.assertSafePath(normalizedKey);

    if (this.driver === "s3" && this.s3Client) {
      try {
        const response = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: this.bucket,
            Key: normalizedKey,
          }),
        );
        if (!response.Body) {
          throw new Error(`FILE_NOT_FOUND: ${relativePath}`);
        }
        return response.Body as Readable;
      } catch (err: unknown) {
        const error = err as {
          name?: string;
          $metadata?: { httpStatusCode?: number };
        };
        if (
          error.name === "NoSuchKey" ||
          error.name === "NotFound" ||
          error.$metadata?.httpStatusCode === 404
        ) {
          throw new Error(`FILE_NOT_FOUND: ${relativePath}`);
        }
        throw err;
      }
    }

    if (!fs.existsSync(fullPath)) {
      throw new Error(`FILE_NOT_FOUND: ${relativePath}`);
    }
    return fs.createReadStream(fullPath);
  }

  /**
   * Check if a file exists in object storage or on disk
   */
  async fileExists(relativePath: string): Promise<boolean> {
    const normalizedKey = relativePath.replace(/\\/g, "/");
    const fullPath = this.assertSafePath(normalizedKey);

    if (this.driver === "s3" && this.s3Client) {
      try {
        await this.s3Client.send(
          new HeadObjectCommand({
            Bucket: this.bucket,
            Key: normalizedKey,
          }),
        );
        return true;
      } catch (err: unknown) {
        const error = err as {
          name?: string;
          $metadata?: { httpStatusCode?: number };
        };
        if (
          error.name === "NotFound" ||
          error.name === "NoSuchKey" ||
          error.$metadata?.httpStatusCode === 404
        ) {
          return false;
        }
        throw err;
      }
    }

    return fs.existsSync(fullPath);
  }

  /**
   * Delete a stored file from S3 or disk
   */
  async deleteFile(relativePath: string): Promise<boolean> {
    const normalizedKey = relativePath.replace(/\\/g, "/");
    const fullPath = this.assertSafePath(normalizedKey);

    if (this.driver === "s3" && this.s3Client) {
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: this.bucket,
            Key: normalizedKey,
          }),
        );
        return true;
      } catch {
        return false;
      }
    }

    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
      return true;
    }
    return false;
  }

  /**
   * Save a buffer (e.g. gzipped audit archive, PDF export) to storage.
   * Supports S3 Object Lock (WORM) retention and SHA-256 checksums for compliance archives.
   */
  async saveArchiveBuffer(
    relativePath: string,
    buffer: Buffer,
    mimeType = "application/gzip",
    options?: {
      objectLockMode?: "GOVERNANCE" | "COMPLIANCE";
      objectLockRetainUntilDate?: Date;
      sha256Base64?: string;
    },
  ): Promise<{
    storagePath: string;
    sizeBytes: number;
    sha256Hex?: string;
    wormLocked?: boolean;
  }> {
    return this.saveBuffer(relativePath, buffer, mimeType, options);
  }

  /**
   * General buffer upload method for PDFs, images, and archives
   */
  async saveBuffer(
    relativePath: string,
    buffer: Buffer,
    mimeType = "application/octet-stream",
    options?: {
      objectLockMode?: "GOVERNANCE" | "COMPLIANCE";
      objectLockRetainUntilDate?: Date;
      sha256Base64?: string;
    },
  ): Promise<{
    storagePath: string;
    sizeBytes: number;
    sha256Hex?: string;
    wormLocked?: boolean;
  }> {
    const normalizedKey = relativePath.replace(/\\/g, "/");
    const fullPath = this.assertSafePath(normalizedKey);
    const sha256Hex = crypto.createHash("sha256").update(buffer).digest("hex");
    const sha256Base64 =
      options?.sha256Base64 ||
      crypto.createHash("sha256").update(buffer).digest("base64");

    if (this.driver === "s3" && this.s3Client) {
      const wormLocked = Boolean(
        options?.objectLockMode && options?.objectLockRetainUntilDate,
      );
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: normalizedKey,
          Body: buffer,
          ContentLength: buffer.length,
          ContentType: mimeType,
          ChecksumSHA256: sha256Base64,
          ...this.getSseParams(),
          ...(wormLocked
            ? {
                ObjectLockMode: options!.objectLockMode,
                ObjectLockRetainUntilDate: options!.objectLockRetainUntilDate,
              }
            : {}),
        }),
      );
      return {
        storagePath: normalizedKey,
        sizeBytes: buffer.length,
        sha256Hex,
        wormLocked,
      };
    }

    const parentDir = path.dirname(fullPath);
    this.ensureDirectoryExists(parentDir);

    await fs.promises.writeFile(fullPath, buffer);
    return {
      storagePath: relativePath,
      sizeBytes: buffer.length,
      sha256Hex,
      wormLocked: false,
    };
  }

  private buildSignaturePayload(
    action: "read" | "write" | "delete",
    key: string,
    expires: number,
    portalScope?: StorageSignatureScope,
  ): string {
    const normalizedKey = key.replace(/\\/g, "/").replace(/^\/+/, "");
    if (portalScope) {
      return `${action}:${normalizedKey}:${expires}:portal:${portalScope.portalType}:${portalScope.portalSubject}`;
    }
    return `${action}:${normalizedKey}:${expires}`;
  }

  /**
   * Generates a cryptographic HMAC-SHA256 signature for local presigned URLs.
   * When `portalScope` is provided, binds the signature exclusively to that portal type and subject.
   */
  generateLocalSignature(
    action: "read" | "write" | "delete",
    key: string,
    expires: number,
    portalScope?: StorageSignatureScope,
  ): string {
    if (portalScope && action !== "read") {
      throw new Error(
        "Portal-scoped storage signatures only permit read access",
      );
    }
    const payload = this.buildSignaturePayload(
      action,
      key,
      expires,
      portalScope,
    );
    return crypto
      .createHmac("sha256", this.signingSecret)
      .update(payload)
      .digest("hex");
  }

  /**
   * Validates an HMAC-SHA256 signature and checks expiry in constant time.
   */
  verifyLocalSignature(
    action: "read" | "write" | "delete",
    key: string,
    expires: number,
    signature: string,
    portalScope?: StorageSignatureScope,
  ): boolean {
    if (!expires || !signature || typeof signature !== "string") {
      return false;
    }

    if (portalScope && action !== "read") {
      return false;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (expires < nowSeconds) {
      return false;
    }

    const expectedSignature = this.generateLocalSignature(
      action,
      key,
      expires,
      portalScope,
    );
    if (signature.length !== expectedSignature.length) {
      return false;
    }

    try {
      return crypto.timingSafeEqual(
        Buffer.from(signature, "hex"),
        Buffer.from(expectedSignature, "hex"),
      );
    } catch {
      return false;
    }
  }

  /**
   * Generates a short-lived portal-scoped download URL bound to a specific external portal context.
   */
  async getPortalDownloadUrl(params: {
    relativePath: string;
    portalType: "client" | "customer" | "subcontractor";
    portalSubject: string;
    expiresInSeconds?: number;
    responseContentDisposition?: string;
  }): Promise<string> {
    const {
      relativePath,
      portalType,
      portalSubject,
      expiresInSeconds = 900,
      responseContentDisposition,
    } = params;
    const normalizedKey = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");

    if (this.driver === "s3" && this.s3Client) {
      const resolvedDisposition = resolveS3ContentDisposition(
        normalizedKey,
        responseContentDisposition,
      );
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: normalizedKey,
        ...(resolvedDisposition && {
          ResponseContentDisposition: resolvedDisposition,
        }),
      });
      return getSignedUrl(this.s3Client, command, {
        expiresIn: expiresInSeconds,
      });
    }

    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const portalScope: StorageSignatureScope = {
      scope: "portal",
      portalType,
      portalSubject,
    };
    const signature = this.generateLocalSignature(
      "read",
      normalizedKey,
      expires,
      portalScope,
    );
    const queryParams = new URLSearchParams({
      expires: String(expires),
      scope: "portal",
      portalType,
      portalSubject,
      signature,
    });
    if (responseContentDisposition?.includes("attachment")) {
      queryParams.set("download", "true");
    }

    return `/api/v1/storage/local/${normalizedKey}?${queryParams.toString()}`;
  }

  /**
   * Generate a presigned download URL for secure client access
   */
  async getPresignedDownloadUrl(
    relativePath: string,
    expiresInSeconds = 3600,
    responseContentDisposition?: string,
  ): Promise<string> {
    const normalizedKey = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");

    if (this.driver === "s3" && this.s3Client) {
      const resolvedDisposition = resolveS3ContentDisposition(
        normalizedKey,
        responseContentDisposition,
      );
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: normalizedKey,
        ...(resolvedDisposition && {
          ResponseContentDisposition: resolvedDisposition,
        }),
      });
      return getSignedUrl(this.s3Client, command, {
        expiresIn: expiresInSeconds,
      });
    }

    // Local fallback endpoint with HMAC signature and expiry
    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const signature = this.generateLocalSignature(
      "read",
      normalizedKey,
      expires,
    );
    const queryParams = new URLSearchParams({
      expires: String(expires),
      signature,
    });
    if (responseContentDisposition?.includes("attachment")) {
      queryParams.set("download", "true");
    }

    return `/api/v1/storage/local/${normalizedKey}?${queryParams.toString()}`;
  }

  /**
   * Extracts a normalized storage key from either a stored relative key
   * (e.g. `tenant/project/category/file.pdf`), a `storage://` URI, or a
   * legacy presigned URL (`/api/v1/storage/local/...` or AWS `X-Amz-Signature`).
   * Returns `null` for external/opaque URLs that are not managed keys.
   */
  extractStorageKey(storedValue: string): string | null {
    const trimmed = storedValue.trim();
    if (!trimmed) {
      return null;
    }

    if (trimmed.startsWith("storage://")) {
      const key = trimmed.slice("storage://".length).replace(/^\/+/, "");
      return key && !key.includes("..") ? key : null;
    }

    const LOCAL_SIGNED_PREFIX = "/api/v1/storage/local/";
    if (trimmed.startsWith(LOCAL_SIGNED_PREFIX)) {
      const pathPart = trimmed.split("?")[0] ?? "";
      const rawKey = pathPart.slice(LOCAL_SIGNED_PREFIX.length);
      try {
        const decoded = decodeURIComponent(rawKey).replace(/^\/+/, "");
        return decoded && !decoded.includes("..") ? decoded : null;
      } catch {
        return null;
      }
    }

    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.pathname.startsWith(LOCAL_SIGNED_PREFIX)) {
          const decoded = decodeURIComponent(
            parsed.pathname.slice(LOCAL_SIGNED_PREFIX.length),
          ).replace(/^\/+/, "");
          return decoded && !decoded.includes("..") ? decoded : null;
        }
        if (parsed.searchParams.has("X-Amz-Signature")) {
          let key = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
          if (this.bucket && key.startsWith(`${this.bucket}/`)) {
            key = key.slice(this.bucket.length + 1);
          }
          return key && !key.includes("..") ? key : null;
        }
      } catch {
        return null;
      }
      return null;
    }

    if (trimmed.startsWith("/")) {
      return null;
    }

    const normalized = trimmed.replace(/\\/g, "/").replace(/^\/+/, "");
    return normalized && !normalized.includes("..") ? normalized : null;
  }

  /**
   * Resolves a persisted document reference (`storageKey` or legacy presigned URL)
   * into a fresh short-lived signed download URL on read. Non-key external URLs
   * pass through unchanged.
   */
  async resolveDocumentUrl(
    storedValue: string,
    expiresInSeconds?: number,
  ): Promise<string>;
  async resolveDocumentUrl(
    storedValue: null | undefined,
    expiresInSeconds?: number,
  ): Promise<null>;
  async resolveDocumentUrl(
    storedValue: string | null | undefined,
    expiresInSeconds?: number,
  ): Promise<string | null>;
  async resolveDocumentUrl(
    storedValue: string | null | undefined,
    expiresInSeconds = 3600,
  ): Promise<string | null> {
    if (!storedValue) {
      return null;
    }
    const storageKey = this.extractStorageKey(storedValue);
    if (!storageKey) {
      return storedValue;
    }
    return this.getPresignedDownloadUrl(storageKey, expiresInSeconds);
  }

  /**
   * Generate a presigned upload URL for direct-to-S3 uploads
   */
  async getPresignedUploadUrl(
    relativePath: string,
    contentType = "application/octet-stream",
    expiresInSeconds = 900,
  ): Promise<string> {
    const normalizedKey = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");

    if (this.driver === "s3" && this.s3Client) {
      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: normalizedKey,
        ContentType: contentType,
      });
      return getSignedUrl(this.s3Client, command, {
        expiresIn: expiresInSeconds,
      });
    }

    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const signature = this.generateLocalSignature(
      "write",
      normalizedKey,
      expires,
    );
    const queryParams = new URLSearchParams({
      expires: String(expires),
      signature,
    });

    return `/api/v1/storage/upload/${normalizedKey}?${queryParams.toString()}`;
  }
}

export const storageService = new StorageService();
