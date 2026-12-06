/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Readable } from "node:stream";
import fs from "node:fs";
import path from "node:path";
import {
  StorageService,
  storageService,
  S3_MULTIPART_PART_SIZE,
} from "@/common/services/storage.service.js";

// Mock AWS S3 client & presigner
const { mockSend } = vi.hoisted(() => ({
  mockSend: vi.fn(),
}));

vi.mock("@aws-sdk/client-s3", () => {
  class MockS3Client {
    send = mockSend;
  }

  class MockPutObjectCommand {
    _type = "PutObjectCommand";
    Key: string;
    Bucket: string;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      Object.assign(this, input);
    }
  }

  class MockGetObjectCommand {
    _type = "GetObjectCommand";
    Key: string;
    Bucket: string;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      Object.assign(this, input);
    }
  }

  class MockDeleteObjectCommand {
    _type = "DeleteObjectCommand";
    Key: string;
    Bucket: string;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      Object.assign(this, input);
    }
  }

  class MockHeadObjectCommand {
    _type = "HeadObjectCommand";
    Key: string;
    Bucket: string;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      Object.assign(this, input);
    }
  }

  class MockCreateMultipartUploadCommand {
    _type = "CreateMultipartUploadCommand";
    Key: string;
    Bucket: string;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      Object.assign(this, input);
    }
  }

  class MockUploadPartCommand {
    _type = "UploadPartCommand";
    Key: string;
    Bucket: string;
    PartNumber: number;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      this.PartNumber = input?.PartNumber;
      Object.assign(this, input);
    }
  }

  class MockCompleteMultipartUploadCommand {
    _type = "CompleteMultipartUploadCommand";
    Key: string;
    Bucket: string;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      Object.assign(this, input);
    }
  }

  class MockAbortMultipartUploadCommand {
    _type = "AbortMultipartUploadCommand";
    Key: string;
    Bucket: string;
    constructor(public input: any) {
      this.Key = input?.Key;
      this.Bucket = input?.Bucket;
      Object.assign(this, input);
    }
  }

  return {
    S3Client: MockS3Client,
    PutObjectCommand: MockPutObjectCommand,
    GetObjectCommand: MockGetObjectCommand,
    DeleteObjectCommand: MockDeleteObjectCommand,
    HeadObjectCommand: MockHeadObjectCommand,
    CreateMultipartUploadCommand: MockCreateMultipartUploadCommand,
    UploadPartCommand: MockUploadPartCommand,
    CompleteMultipartUploadCommand: MockCompleteMultipartUploadCommand,
    AbortMultipartUploadCommand: MockAbortMultipartUploadCommand,
  };
});

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi
    .fn()
    .mockImplementation(async (_client, command, options) => {
      return `https://s3.amazonaws.com/mock-bucket/${command.Key}?expires=${options.expiresIn}`;
    }),
}));

describe("StorageService — Cloud Object Storage & Local Fallback (GAP-5)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";
  const documentId = "33333333-3333-3333-3333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Default Singleton Instance", () => {
    it("exports an initialized storageService singleton instance", () => {
      expect(storageService).toBeDefined();
      expect(typeof storageService.saveFile).toBe("function");
      expect(typeof storageService.getPresignedDownloadUrl).toBe("function");
      expect(typeof storageService.getPresignedUploadUrl).toBe("function");
    });
  });

  describe("S3 / MinIO Cloud Storage Driver", () => {
    let s3Storage: StorageService;

    beforeEach(() => {
      s3Storage = new StorageService({
        driver: "s3",
        bucket: "pillar-production-storage",
        region: "us-west-2",
        endpoint: "https://minio.pillar.internal:9000",
        forcePathStyle: true,
        accessKeyId: "mock-key",
        secretAccessKey: "mock-secret",
      });
    });

    it("initializes with S3 driver and configured bucket/region", () => {
      expect(s3Storage.getDriver()).toBe("s3");
      expect(s3Storage.getBucket()).toBe("pillar-production-storage");
      expect(s3Storage.getS3Client()).toBeDefined();
    });

    it("uploads a file stream to S3 with content length and type", async () => {
      mockSend.mockResolvedValue({});

      const fileContent = "Architectural blueprint specification content";
      const stream = Readable.from([Buffer.from(fileContent)]);

      const result = await s3Storage.saveFile({
        tenantId,
        projectId,
        documentId,
        versionNumber: 1,
        fileName: "blueprint final.pdf",
        stream,
        mimeType: "application/pdf",
      });

      expect(result.storagePath).toBe(
        `${tenantId}/${projectId}/${documentId}/v1_blueprint_final.pdf`,
      );
      expect(result.sizeBytes).toBe(Buffer.byteLength(fileContent));

      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          _type: "PutObjectCommand",
          Bucket: "pillar-production-storage",
          Key: `${tenantId}/${projectId}/${documentId}/v1_blueprint_final.pdf`,
          ContentType: "application/pdf",
          ContentLength: Buffer.byteLength(fileContent),
        }),
      );
    });

    it("streams large uploads (>= 5 MiB) via S3 multipart upload without full-file buffering (ARCH-04)", async () => {
      mockSend.mockImplementation(async (cmd: any) => {
        if (cmd._type === "CreateMultipartUploadCommand") {
          return { UploadId: "upload-id-arch04" };
        }
        if (cmd._type === "UploadPartCommand") {
          return { ETag: `"etag-part-${cmd.PartNumber}"` };
        }
        return {};
      });

      const partSize = S3_MULTIPART_PART_SIZE;
      const tailBytes = 1024;
      const chunk1 = Buffer.alloc(partSize, 0x41);
      const chunk2 = Buffer.alloc(tailBytes, 0x42);

      const stream = Readable.from([chunk1, chunk2]);
      const result = await s3Storage.saveFile({
        tenantId,
        projectId,
        documentId,
        versionNumber: 3,
        fileName: "bim-model.ifc",
        stream,
        mimeType: "application/x-step",
      });

      expect(result.sizeBytes).toBe(partSize + tailBytes);
      const types = mockSend.mock.calls.map((c) => c[0]._type);
      expect(types).toEqual([
        "CreateMultipartUploadCommand",
        "UploadPartCommand",
        "UploadPartCommand",
        "CompleteMultipartUploadCommand",
      ]);
      expect(mockSend.mock.calls[1]?.[0]?.ContentLength).toBe(partSize);
      expect(mockSend.mock.calls[2]?.[0]?.ContentLength).toBe(tailBytes);
      expect(mockSend.mock.calls[3]?.[0]?.MultipartUpload.Parts).toEqual([
        { ETag: '"etag-part-1"', PartNumber: 1 },
        { ETag: '"etag-part-2"', PartNumber: 2 },
      ]);
    });

    it("aborts S3 multipart upload when part upload fails mid-stream (ARCH-04)", async () => {
      mockSend.mockImplementation(async (cmd: any) => {
        if (cmd._type === "CreateMultipartUploadCommand") {
          return { UploadId: "upload-id-abort" };
        }
        if (cmd._type === "UploadPartCommand" && cmd.PartNumber === 2) {
          throw new Error("S3 transient network error");
        }
        if (cmd._type === "UploadPartCommand") {
          return { ETag: '"etag-1"' };
        }
        return {};
      });

      const stream = Readable.from([
        Buffer.alloc(S3_MULTIPART_PART_SIZE, 0x41),
        Buffer.alloc(512, 0x42),
      ]);

      await expect(
        s3Storage.saveStream("tenant-1/large-upload.bin", stream),
      ).rejects.toThrow("S3 transient network error");

      const types = mockSend.mock.calls.map((c) => c[0]._type);
      expect(types).toContain("AbortMultipartUploadCommand");
    });

    it("sanitizes filenames to prevent path traversal in S3 keys", async () => {
      mockSend.mockResolvedValue({});

      const stream = Readable.from(["safe"]);
      const result = await s3Storage.saveFile({
        tenantId,
        projectId,
        documentId,
        versionNumber: 2,
        fileName: "../../../etc/passwd",
        stream,
      });

      expect(result.storagePath).not.toContain("..");
      expect(result.storagePath).toBe(
        `${tenantId}/${projectId}/${documentId}/v2_passwd`,
      );
    });

    it("verifies file existence via HeadObjectCommand", async () => {
      mockSend.mockResolvedValue({});

      const exists = await s3Storage.fileExists(
        `${tenantId}/${projectId}/${documentId}/v1_file.pdf`,
      );

      expect(exists).toBe(true);
      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          _type: "HeadObjectCommand",
          Bucket: "pillar-production-storage",
          Key: `${tenantId}/${projectId}/${documentId}/v1_file.pdf`,
        }),
      );
    });

    it("returns false from fileExists when S3 responds with 404 / NotFound", async () => {
      const notFoundError = new Error("Not Found");
      (notFoundError as any).name = "NotFound";
      (notFoundError as any).$metadata = { httpStatusCode: 404 };
      mockSend.mockRejectedValue(notFoundError);

      const exists = await s3Storage.fileExists("missing-file.pdf");
      expect(exists).toBe(false);
    });

    it("retrieves a readable stream from S3 via GetObjectCommand", async () => {
      const mockStream = Readable.from(["file chunk 1", "file chunk 2"]);
      mockSend.mockResolvedValue({
        Body: mockStream,
      });

      const stream = await s3Storage.getFileStream(
        `${tenantId}/${projectId}/${documentId}/v1_file.pdf`,
      );

      expect(stream).toBe(mockStream);
      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          _type: "GetObjectCommand",
          Bucket: "pillar-production-storage",
          Key: `${tenantId}/${projectId}/${documentId}/v1_file.pdf`,
        }),
      );
    });

    it("throws FILE_NOT_FOUND error when object does not exist in S3", async () => {
      const notFoundError = new Error("NoSuchKey");
      (notFoundError as any).name = "NoSuchKey";
      mockSend.mockRejectedValue(notFoundError);

      await expect(s3Storage.getFileStream("nonexistent.pdf")).rejects.toThrow(
        "FILE_NOT_FOUND: nonexistent.pdf",
      );
    });

    it("deletes a stored file via DeleteObjectCommand", async () => {
      mockSend.mockResolvedValue({});

      const deleted = await s3Storage.deleteFile(
        `${tenantId}/${projectId}/${documentId}/v1_file.pdf`,
      );

      expect(deleted).toBe(true);
      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          _type: "DeleteObjectCommand",
          Bucket: "pillar-production-storage",
          Key: `${tenantId}/${projectId}/${documentId}/v1_file.pdf`,
        }),
      );
    });

    it("saves buffer (e.g. audit archive) via saveArchiveBuffer", async () => {
      mockSend.mockResolvedValue({});

      const buffer = Buffer.from("compressed audit archive data");
      const result = await s3Storage.saveArchiveBuffer(
        `archives/${tenantId}/2026-10.json.gz`,
        buffer,
      );

      expect(result.storagePath).toBe(`archives/${tenantId}/2026-10.json.gz`);
      expect(result.sizeBytes).toBe(buffer.length);
      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          _type: "PutObjectCommand",
          Bucket: "pillar-production-storage",
          Key: `archives/${tenantId}/2026-10.json.gz`,
          ContentType: "application/gzip",
        }),
      );
    });

    it("generates presigned download URL with custom expiration", async () => {
      const url = await s3Storage.getPresignedDownloadUrl(
        `${tenantId}/${projectId}/${documentId}/v1_file.pdf`,
        1800,
        'attachment; filename="file.pdf"',
      );

      expect(url).toContain("https://s3.amazonaws.com/mock-bucket/");
      expect(url).toContain("expires=1800");
    });

    it("forces attachment ResponseContentDisposition on S3 presigned URLs for dangerous inline extensions", async () => {
      const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
      vi.mocked(getSignedUrl).mockClear();

      await s3Storage.getPresignedDownloadUrl(
        `${tenantId}/${projectId}/${documentId}/diagram.svg`,
        900,
      );

      expect(getSignedUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          _type: "GetObjectCommand",
          ResponseContentDisposition: 'attachment; filename="diagram.svg"',
        }),
        { expiresIn: 900 },
      );
    });

    it("generates presigned upload URL with content type", async () => {
      const url = await s3Storage.getPresignedUploadUrl(
        `${tenantId}/${projectId}/direct_upload.png`,
        "image/png",
        600,
      );

      expect(url).toContain("https://s3.amazonaws.com/mock-bucket/");
      expect(url).toContain("expires=600");
    });
  });

  describe("Local Filesystem Fallback Driver", () => {
    const tempDir = path.join(process.cwd(), "temp-test-storage");
    let localStorage: StorageService;

    beforeEach(() => {
      localStorage = new StorageService({
        driver: "local",
        baseDir: tempDir,
      });
    });

    it("initializes with local driver and creates base directory", () => {
      expect(localStorage.getDriver()).toBe("local");
      expect(fs.existsSync(tempDir)).toBe(true);
    });

    it("saves a readable file stream to local filesystem and calculates size", async () => {
      const fileContent = "Local test file content";
      const stream = Readable.from([Buffer.from(fileContent)]);

      const result = await localStorage.saveFile({
        tenantId,
        projectId,
        documentId,
        versionNumber: 1,
        fileName: "test-doc.txt",
        stream,
      });

      expect(result.sizeBytes).toBe(Buffer.byteLength(fileContent));
      const fullPath = path.join(tempDir, result.storagePath);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.readFileSync(fullPath, "utf8")).toBe(fileContent);

      // Cleanup
      await localStorage.deleteFile(result.storagePath);
    });

    it("checks fileExists accurately on disk", async () => {
      const buffer = Buffer.from("audit archive");
      const relativePath = `test-archive-${Date.now()}.gz`;

      expect(await localStorage.fileExists(relativePath)).toBe(false);

      await localStorage.saveArchiveBuffer(relativePath, buffer);
      expect(await localStorage.fileExists(relativePath)).toBe(true);

      // Cleanup
      await localStorage.deleteFile(relativePath);
      expect(await localStorage.fileExists(relativePath)).toBe(false);
    });

    it("returns local URL routes for presigned download and upload fallbacks with valid HMAC signature", async () => {
      const downloadUrl =
        await localStorage.getPresignedDownloadUrl("test.pdf");
      expect(downloadUrl).toContain("/api/v1/storage/local/test.pdf?expires=");
      expect(downloadUrl).toContain("&signature=");

      const uploadUrl = await localStorage.getPresignedUploadUrl("new.pdf");
      expect(uploadUrl).toContain("/api/v1/storage/upload/new.pdf?expires=");
      expect(uploadUrl).toContain("&signature=");

      // Extract signature and expires from download URL
      const urlObj = new URL(downloadUrl, "http://localhost:4000");
      const expires = Number(urlObj.searchParams.get("expires"));
      const signature = urlObj.searchParams.get("signature")!;

      expect(expires).toBeGreaterThan(Math.floor(Date.now() / 1000));
      expect(signature).toHaveLength(64);

      // Verify signature succeeds
      expect(
        localStorage.verifyLocalSignature(
          "read",
          "test.pdf",
          expires,
          signature,
        ),
      ).toBe(true);

      // Verify wrong action fails
      expect(
        localStorage.verifyLocalSignature(
          "write",
          "test.pdf",
          expires,
          signature,
        ),
      ).toBe(false);

      // Verify altered key fails
      expect(
        localStorage.verifyLocalSignature(
          "read",
          "other-tenant/test.pdf",
          expires,
          signature,
        ),
      ).toBe(false);

      // Verify expired timestamp fails
      expect(
        localStorage.verifyLocalSignature(
          "read",
          "test.pdf",
          Math.floor(Date.now() / 1000) - 10,
          signature,
        ),
      ).toBe(false);
    });

    it("generates and verifies portal-scoped signed download URLs and blocks scope tampering or write reuse", async () => {
      const portalUrl = await localStorage.getPortalDownloadUrl({
        relativePath: `${tenantId}/${projectId}/photo.jpg`,
        portalType: "client",
        portalSubject: projectId,
        expiresInSeconds: 600,
      });

      expect(portalUrl).toContain(
        `/api/v1/storage/local/${tenantId}/${projectId}/photo.jpg?`,
      );
      expect(portalUrl).toContain("scope=portal");
      expect(portalUrl).toContain("portalType=client");
      expect(portalUrl).toContain(`portalSubject=${projectId}`);

      const urlObj = new URL(portalUrl, "http://localhost:4000");
      const expires = Number(urlObj.searchParams.get("expires"));
      const signature = urlObj.searchParams.get("signature")!;
      const key = `${tenantId}/${projectId}/photo.jpg`;

      // Valid portal scope succeeds
      expect(
        localStorage.verifyLocalSignature("read", key, expires, signature, {
          scope: "portal",
          portalType: "client",
          portalSubject: projectId,
        }),
      ).toBe(true);

      // Unscoped verification rejects portal-signed signature
      expect(
        localStorage.verifyLocalSignature("read", key, expires, signature),
      ).toBe(false);

      // Wrong portal subject fails
      expect(
        localStorage.verifyLocalSignature("read", key, expires, signature, {
          scope: "portal",
          portalType: "client",
          portalSubject: "99999999-9999-9999-9999-999999999999",
        }),
      ).toBe(false);

      // Portal scope rejects write/delete
      expect(
        localStorage.verifyLocalSignature("write", key, expires, signature, {
          scope: "portal",
          portalType: "client",
          portalSubject: projectId,
        }),
      ).toBe(false);
    });
  });

  describe("Production Durability Enforcement & Read-Time URL Resolution (REL-02)", () => {
    it("throws on startup in production/staging when local driver or missing S3 bucket is configured", () => {
      const prevNodeEnv = process.env.NODE_ENV;
      const prevDriver = process.env.STORAGE_DRIVER;
      const prevBucket = process.env.S3_BUCKET;
      const prevAwsBucket = process.env.AWS_S3_BUCKET;

      try {
        process.env.NODE_ENV = "production";
        delete process.env.S3_BUCKET;
        delete process.env.AWS_S3_BUCKET;
        delete process.env.STORAGE_DRIVER;

        expect(() => new StorageService({ driver: "local" })).toThrow(
          /REL-02.*local/i,
        );
        expect(() => new StorageService({ driver: "auto" })).toThrow(
          /REL-02.*S3_BUCKET/i,
        );
        expect(() => new StorageService({ driver: "s3" })).toThrow(
          /REL-02.*S3_BUCKET/i,
        );

        process.env.NODE_ENV = "staging";
        expect(() => new StorageService({ driver: "local" })).toThrow(
          /REL-02.*local/i,
        );
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
        if (prevDriver === undefined) delete process.env.STORAGE_DRIVER;
        else process.env.STORAGE_DRIVER = prevDriver;
        if (prevBucket === undefined) delete process.env.S3_BUCKET;
        else process.env.S3_BUCKET = prevBucket;
        if (prevAwsBucket === undefined) delete process.env.AWS_S3_BUCKET;
        else process.env.AWS_S3_BUCKET = prevAwsBucket;
      }
    });

    it("auto-selects s3 in production when S3_BUCKET is set even with IAM roles (no static keys)", () => {
      const prevNodeEnv = process.env.NODE_ENV;
      const prevBucket = process.env.S3_BUCKET;

      try {
        process.env.NODE_ENV = "production";
        process.env.S3_BUCKET = "pillar-prod-docs";

        const iamStorage = new StorageService({ driver: "auto" });
        expect(iamStorage.getDriver()).toBe("s3");
        expect(iamStorage.getBucket()).toBe("pillar-prod-docs");
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
        if (prevBucket === undefined) delete process.env.S3_BUCKET;
        else process.env.S3_BUCKET = prevBucket;
      }
    });

    it("attaches SSE-KMS parameters to PutObjectCommand when configured", async () => {
      mockSend.mockResolvedValue({});
      const kmsStorage = new StorageService({
        driver: "s3",
        bucket: "pillar-kms-bucket",
        region: "us-east-1",
        accessKeyId: "mock-key",
        secretAccessKey: "mock-secret",
        sseMode: "aws:kms",
        kmsKeyId: "arn:aws:kms:us-east-1:123456789012:key/test-key",
      });

      await kmsStorage.saveBuffer(
        `${tenantId}/${projectId}/lien-waivers/lw-kms.pdf`,
        Buffer.from("%PDF-1.4"),
        "application/pdf",
      );

      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          _type: "PutObjectCommand",
          ServerSideEncryption: "aws:kms",
          SSEKMSKeyId: "arn:aws:kms:us-east-1:123456789012:key/test-key",
        }),
      );
    });

    it("resolves immutable storage keys and legacy expired presigned URLs into fresh signed download URLs on read", async () => {
      const s3Storage = new StorageService({
        driver: "s3",
        bucket: "pillar-production-storage",
        region: "us-east-1",
        accessKeyId: "mock-key",
        secretAccessKey: "mock-secret",
      });

      const key = `${tenantId}/${projectId}/lien-waivers/lien-waiver-123.pdf`;
      const freshFromKey = await s3Storage.resolveDocumentUrl(key, 1800);
      expect(freshFromKey).toBe(
        `https://s3.amazonaws.com/mock-bucket/${key}?expires=1800`,
      );

      const legacyExpiredS3Url = `https://s3.us-east-1.amazonaws.com/pillar-production-storage/${key}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&X-Amz-Signature=deadbeef`;
      const reSignedFromLegacyS3 = await s3Storage.resolveDocumentUrl(
        legacyExpiredS3Url,
        900,
      );
      expect(reSignedFromLegacyS3).toBe(
        `https://s3.amazonaws.com/mock-bucket/${key}?expires=900`,
      );

      const legacyLocalUrl = `/api/v1/storage/local/${key}?expires=1000&signature=oldsig`;
      const reSignedFromLocal =
        await s3Storage.resolveDocumentUrl(legacyLocalUrl);
      expect(reSignedFromLocal).toBe(
        `https://s3.amazonaws.com/mock-bucket/${key}?expires=3600`,
      );

      // External / non-key URLs and nulls remain intact
      expect(
        await s3Storage.resolveDocumentUrl("https://example.com/static.pdf"),
      ).toBe("https://example.com/static.pdf");
      expect(await s3Storage.resolveDocumentUrl(null)).toBeNull();
      expect(await s3Storage.resolveDocumentUrl(undefined)).toBeNull();
    });
  });
});
