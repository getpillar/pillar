import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { authConfig } from "@pillar/config";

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
  signingSecret?: string;
}

export class StorageService {
  private baseDir: string;
  private bucket: string;
  private region: string;
  private endpoint?: string;
  private forcePathStyle: boolean;
  private driver: "s3" | "local";
  private s3Client: S3Client | null = null;
  private signingSecret: string;

  constructor(config?: StorageConfig) {
    this.baseDir = config?.baseDir || UPLOADS_BASE_DIR;
    this.signingSecret =
      config?.signingSecret ||
      process.env.STORAGE_SIGNING_SECRET ||
      authConfig?.jwtSecret ||
      "pillar-storage-secret-key-minimum-32-chars";
    this.bucket =
      config?.bucket ||
      process.env.S3_BUCKET ||
      process.env.AWS_S3_BUCKET ||
      "pillar-storage";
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

    const accessKeyId =
      config?.accessKeyId ||
      process.env.AWS_ACCESS_KEY_ID ||
      process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey =
      config?.secretAccessKey ||
      process.env.AWS_SECRET_ACCESS_KEY ||
      process.env.S3_SECRET_ACCESS_KEY;

    // Driver selection
    const requestedDriver =
      config?.driver ||
      (process.env.STORAGE_DRIVER as "s3" | "local") ||
      "auto";

    if (requestedDriver === "s3") {
      this.driver = "s3";
    } else if (requestedDriver === "local") {
      this.driver = "local";
    } else {
      // Auto: select S3 if credentials or custom endpoint + bucket are present
      const hasCredentials = Boolean(accessKeyId && secretAccessKey);
      const hasEndpoint = Boolean(this.endpoint);
      const hasBucket = Boolean(
        process.env.S3_BUCKET || process.env.AWS_S3_BUCKET,
      );

      this.driver =
        (hasCredentials || hasEndpoint) && hasBucket ? "s3" : "local";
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
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const buffer = Buffer.concat(chunks);

      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: relativePath,
          Body: buffer,
          ContentLength: buffer.length,
          ContentType: mimeType || "application/octet-stream",
        }),
      );

      return {
        storagePath: relativePath,
        sizeBytes: buffer.length,
      };
    }

    // Local filesystem driver
    const fullPath = this.assertSafePath(relativePath);
    const parentDir = path.dirname(fullPath);
    this.ensureDirectoryExists(parentDir);

    let bytesWritten = 0;
    stream.on("data", (chunk: Buffer) => {
      bytesWritten += chunk.length;
    });

    const writeStream = fs.createWriteStream(fullPath);
    await pipeline(stream, writeStream);

    return {
      storagePath: relativePath,
      sizeBytes: bytesWritten,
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
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const buffer = Buffer.concat(chunks);

      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: normalizedKey,
          Body: buffer,
          ContentLength: buffer.length,
          ContentType: mimeType,
        }),
      );

      return {
        storagePath: normalizedKey,
        sizeBytes: buffer.length,
      };
    }

    const parentDir = path.dirname(fullPath);
    this.ensureDirectoryExists(parentDir);

    let bytesWritten = 0;
    stream.on("data", (chunk: Buffer) => {
      bytesWritten += chunk.length;
    });

    const writeStream = fs.createWriteStream(fullPath);
    await pipeline(stream, writeStream);

    return {
      storagePath: normalizedKey,
      sizeBytes: bytesWritten,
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
   * Save a buffer (e.g. gzipped audit archive, PDF export) to storage
   */
  async saveArchiveBuffer(
    relativePath: string,
    buffer: Buffer,
    mimeType = "application/gzip",
  ): Promise<{ storagePath: string; sizeBytes: number }> {
    return this.saveBuffer(relativePath, buffer, mimeType);
  }

  /**
   * General buffer upload method for PDFs, images, and archives
   */
  async saveBuffer(
    relativePath: string,
    buffer: Buffer,
    mimeType = "application/octet-stream",
  ): Promise<{ storagePath: string; sizeBytes: number }> {
    const normalizedKey = relativePath.replace(/\\/g, "/");
    const fullPath = this.assertSafePath(normalizedKey);

    if (this.driver === "s3" && this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: normalizedKey,
          Body: buffer,
          ContentLength: buffer.length,
          ContentType: mimeType,
        }),
      );
      return {
        storagePath: normalizedKey,
        sizeBytes: buffer.length,
      };
    }

    const parentDir = path.dirname(fullPath);
    this.ensureDirectoryExists(parentDir);

    await fs.promises.writeFile(fullPath, buffer);
    return {
      storagePath: relativePath,
      sizeBytes: buffer.length,
    };
  }

  /**
   * Generates a cryptographic HMAC-SHA256 signature for local presigned URLs.
   */
  generateLocalSignature(
    action: "read" | "write" | "delete",
    key: string,
    expires: number,
  ): string {
    const normalizedKey = key.replace(/\\/g, "/").replace(/^\/+/, "");
    const payload = `${action}:${normalizedKey}:${expires}`;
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
  ): boolean {
    if (!expires || !signature || typeof signature !== "string") {
      return false;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (expires < nowSeconds) {
      return false;
    }

    const expectedSignature = this.generateLocalSignature(action, key, expires);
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
   * Generate a presigned download URL for secure client access
   */
  async getPresignedDownloadUrl(
    relativePath: string,
    expiresInSeconds = 3600,
    responseContentDisposition?: string,
  ): Promise<string> {
    const normalizedKey = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");

    if (this.driver === "s3" && this.s3Client) {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: normalizedKey,
        ...(responseContentDisposition && {
          ResponseContentDisposition: responseContentDisposition,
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
