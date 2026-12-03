/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import { Readable } from "node:stream";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { errorHandler } from "@/plugins/error.plugin.js";
import { Role } from "@pillar/shared";
import {
  storageRoutes,
  getMimeTypeFromFilename,
} from "@/modules/documents/routes/storage.routes.js";
import { storageService } from "@/common/services/storage.service.js";

const { mockVerifyLocalSignature, mockGenerateLocalSignature } = vi.hoisted(
  () => ({
    mockVerifyLocalSignature: vi.fn(),
    mockGenerateLocalSignature: vi.fn(),
  }),
);

// Mock storageService methods and @pillar/database
vi.mock("@pillar/database", () => ({
  prisma: {
    document: { findFirst: vi.fn(), aggregate: vi.fn() },
    documentVersion: { findFirst: vi.fn(), aggregate: vi.fn() },
    project: { findFirst: vi.fn() },
    subcontractor: { findFirst: vi.fn() },
    customerAccount: { findFirst: vi.fn() },
  },
  tenantContext: {
    getStore: vi.fn(),
    run: vi.fn((_c: unknown, fn: () => unknown) => fn()),
  },
  withSystemRlsBypass: vi.fn((fn: () => unknown) => fn()),
}));

vi.mock("@/common/services/storage.service.js", () => ({
  storageService: {
    fileExists: vi.fn(),
    getFileStream: vi.fn(),
    getFileMetadata: vi.fn(),
    saveStream: vi.fn(),
    deleteFile: vi.fn(),
    assertSafePath: vi.fn(),
    getBaseDir: vi.fn().mockReturnValue("/mock/uploads"),
    generateLocalSignature: mockGenerateLocalSignature,
    verifyLocalSignature: mockVerifyLocalSignature,
  },
}));

describe("Local Storage Provider Routes Unit Test Suite (/storage)", () => {
  let app: any;
  const testKey = "tenant-1/project-2/doc-3/v1_drawing.pdf";
  const validExpires = Math.floor(Date.now() / 1000) + 3600;
  const validSig = "valid_test_signature_hex";

  beforeEach(async () => {
    vi.clearAllMocks();

    mockVerifyLocalSignature.mockImplementation(
      (_action: string, _key: string, expires: number, signature: string) => {
        return (
          signature === validSig && expires > Math.floor(Date.now() / 1000)
        );
      },
    );
    mockGenerateLocalSignature.mockReturnValue(validSig);

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    // Register storageRoutes under /storage matching production router
    await app.register(storageRoutes, { prefix: "/storage" });
    await app.ready();
  });

  // 1. MIME Type Resolution
  describe("getMimeTypeFromFilename", () => {
    it("correctly identifies common construction & office file types", () => {
      expect(getMimeTypeFromFilename("drawing.pdf")).toBe("application/pdf");
      expect(getMimeTypeFromFilename("site_photo.png")).toBe("image/png");
      expect(getMimeTypeFromFilename("inspection.jpg")).toBe("image/jpeg");
      expect(getMimeTypeFromFilename("blueprint.dwg")).toBe("application/acad");
      expect(getMimeTypeFromFilename("schedule.xlsx")).toBe(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      expect(getMimeTypeFromFilename("report.csv")).toBe("text/csv");
      expect(getMimeTypeFromFilename("notes.txt")).toBe("text/plain");
      expect(getMimeTypeFromFilename("unknown.customext")).toBe(
        "application/octet-stream",
      );
    });
  });

  // 2. GET /storage/local/* (Download / View)
  describe("GET /storage/local/*", () => {
    it("streams existing file with 200 OK and inline Content-Disposition with valid signature", async () => {
      const fakeStream = Readable.from(["file binary content chunk"]);
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.getFileMetadata).mockResolvedValueOnce({
        sizeBytes: 1024,
        lastModified: new Date("2026-04-01T12:00:00Z"),
      });
      vi.mocked(storageService.getFileStream).mockResolvedValueOnce(
        fakeStream as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${testKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
      expect(response.headers["content-disposition"]).toContain(
        'inline; filename="v1_drawing.pdf"',
      );
      expect(response.headers["content-length"]).toBe("1024");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.body).toBe("file binary content chunk");
      expect(storageService.fileExists).toHaveBeenCalledWith(testKey);
      expect(storageService.getFileStream).toHaveBeenCalledWith(testKey);
    });

    it("uses attachment Content-Disposition when ?download=true is provided", async () => {
      const fakeStream = Readable.from(["downloadable content"]);
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.getFileMetadata).mockResolvedValueOnce({
        sizeBytes: 500,
      });
      vi.mocked(storageService.getFileStream).mockResolvedValueOnce(
        fakeStream as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${testKey}?expires=${validExpires}&signature=${validSig}&download=true`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-disposition"]).toContain(
        'attachment; filename="v1_drawing.pdf"',
      );
    });

    it("prevents Stored XSS by forcing attachment and CSP on .html files even without download=true", async () => {
      const htmlKey = "tenant-1/project-1/exploit.html";
      const fakeStream = Readable.from(["<script>alert(1)</script>"]);
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.getFileMetadata).mockResolvedValueOnce({
        sizeBytes: 28,
      });
      vi.mocked(storageService.getFileStream).mockResolvedValueOnce(
        fakeStream as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${htmlKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("text/html");
      expect(response.headers["content-disposition"]).toContain(
        'attachment; filename="exploit.html"',
      );
      expect(response.headers["content-security-policy"]).toContain(
        "default-src 'none'",
      );
    });

    it("prevents Stored XSS by forcing attachment and CSP on .svg files", async () => {
      const svgKey = "tenant-1/project-1/badge.svg";
      const fakeStream = Readable.from(["<svg onload=alert(1)>"]);
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.getFileMetadata).mockResolvedValueOnce({
        sizeBytes: 24,
      });
      vi.mocked(storageService.getFileStream).mockResolvedValueOnce(
        fakeStream as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${svgKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("image/svg+xml");
      expect(response.headers["content-disposition"]).toContain(
        'attachment; filename="badge.svg"',
      );
      expect(response.headers["content-security-policy"]).toContain(
        "default-src 'none'",
      );
    });

    it("returns 401 Unauthorized when no signature or auth is provided", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${testKey}`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("UNAUTHORIZED");
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });

    it("returns 401 Unauthorized on invalid/tampered signature", async () => {
      mockVerifyLocalSignature.mockReturnValueOnce(false);

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${testKey}?expires=${validExpires}&signature=tampered_signature`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("INVALID_SIGNATURE");
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });

    it("returns 403 Forbidden when presigned URL is expired", async () => {
      const expiredTimestamp = Math.floor(Date.now() / 1000) - 100;

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${testKey}?expires=${expiredTimestamp}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("URL_EXPIRED");
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });

    it("allows access with authenticated user context matching tenantId", async () => {
      const fakeStream = Readable.from(["authorized content"]);
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.getFileStream).mockResolvedValueOnce(
        fakeStream as any,
      );

      // Inject with decorator hook mocking authenticated user
      const authenticatedApp = Fastify();
      authenticatedApp.setValidatorCompiler(validatorCompiler);
      authenticatedApp.setSerializerCompiler(serializerCompiler);
      await authenticatedApp.register(errorHandler);
      authenticatedApp.addHook("preHandler", async (req) => {
        req.tenantId = "tenant-1";
        req.userId = "user-123";
        req.userRole = Role.Owner;
      });
      await authenticatedApp.register(storageRoutes, { prefix: "/storage" });
      await authenticatedApp.ready();

      const response = await authenticatedApp.inject({
        method: "GET",
        url: `/storage/local/${testKey}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.body).toBe("authorized content");
    });

    it("returns 403 Forbidden when authenticated user belongs to a different tenant", async () => {
      const crossTenantApp = Fastify();
      crossTenantApp.setValidatorCompiler(validatorCompiler);
      crossTenantApp.setSerializerCompiler(serializerCompiler);
      await crossTenantApp.register(errorHandler);
      crossTenantApp.addHook("preHandler", async (req) => {
        req.tenantId = "tenant-other";
        req.userId = "user-other";
        req.userRole = Role.Owner;
      });
      await crossTenantApp.register(storageRoutes, { prefix: "/storage" });
      await crossTenantApp.ready();

      const response = await crossTenantApp.inject({
        method: "GET",
        url: `/storage/local/${testKey}`,
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });

    it("returns 404 when file does not exist", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(false);

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${testKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: "NOT_FOUND",
          }),
        }),
      );
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });

    it("returns 400 Bad Request on path traversal attempt", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/storage/local/folder/..%2f..%2fetc/passwd",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: "INVALID_PATH",
          }),
        }),
      );
      expect(storageService.getFileStream).not.toHaveBeenCalled();
    });

    it("returns 400 Bad Request when assertSafePath throws", async () => {
      vi.mocked(storageService.assertSafePath).mockImplementationOnce(() => {
        throw new Error("Path traversal attempt detected");
      });

      const response = await app.inject({
        method: "GET",
        url: "/storage/local/sneaky/path",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_PATH");
    });
  });

  // 3. HEAD /storage/local/*
  describe("HEAD /storage/local/*", () => {
    it("returns 200 with headers and empty body for existing file with valid signature", async () => {
      const fakeStream = Readable.from(["image bytes"]);
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.getFileMetadata).mockResolvedValueOnce({
        sizeBytes: 2048,
        lastModified: new Date("2026-05-01T10:00:00Z"),
      });
      vi.mocked(storageService.getFileStream).mockResolvedValueOnce(
        fakeStream as any,
      );

      const response = await app.inject({
        method: "HEAD",
        url: `/storage/local/${testKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
      expect(response.headers["content-length"]).toBe("2048");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.body).toBe("");
    });

    it("returns 401 Unauthorized when no signature or auth is provided", async () => {
      const response = await app.inject({
        method: "HEAD",
        url: `/storage/local/${testKey}`,
      });

      expect(response.statusCode).toBe(401);
    });

    it("returns 404 when file does not exist", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(false);

      const response = await app.inject({
        method: "HEAD",
        url: `/storage/local/${testKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("returns 400 on path traversal in HEAD request", async () => {
      const response = await app.inject({
        method: "HEAD",
        url: "/storage/local/folder/..%2fsneaky",
      });

      expect(response.statusCode).toBe(400);
    });
  });

  // 4. PUT & POST /storage/upload/* (Uploads)
  describe("PUT & POST /storage/upload/*", () => {
    const uploadKey = "tenant-1/project-1/contract.pdf";

    it("PUT saves raw binary stream with valid signature and returns 201 Created", async () => {
      vi.mocked(storageService.saveStream).mockResolvedValueOnce({
        storagePath: uploadKey,
        sizeBytes: 1500,
      });

      const fileBuffer = Buffer.from("%PDF-1.4\nPDF file raw binary data");

      const response = await app.inject({
        method: "PUT",
        url: `/storage/upload/${uploadKey}?expires=${validExpires}&signature=${validSig}`,
        headers: {
          "content-type": "application/pdf",
        },
        payload: fileBuffer,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({
        success: true,
        data: {
          key: uploadKey,
          sizeBytes: 1500,
          url: `/api/v1/storage/local/${uploadKey}`,
        },
      });
      expect(storageService.saveStream).toHaveBeenCalledWith(
        uploadKey,
        expect.anything(),
        "application/pdf",
      );
    });

    it("POST saves uploaded content with valid signature and returns 201 Created", async () => {
      const textUploadKey = "tenant-1/project-1/notes.txt";
      vi.mocked(storageService.saveStream).mockResolvedValueOnce({
        storagePath: textUploadKey,
        sizeBytes: 800,
      });

      const response = await app.inject({
        method: "POST",
        url: `/storage/upload/${textUploadKey}?expires=${validExpires}&signature=${validSig}`,
        headers: {
          "content-type": "text/plain",
        },
        payload: "Text file content",
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({
        success: true,
        data: {
          key: textUploadKey,
          sizeBytes: 800,
          url: `/api/v1/storage/local/${textUploadKey}`,
        },
      });
    });

    it("rejects disguised executables, active HTML/SVG scripts, and EICAR payloads on upload [SEC-04]", async () => {
      const exeRes = await app.inject({
        method: "PUT",
        url: `/storage/upload/${uploadKey}?expires=${validExpires}&signature=${validSig}`,
        headers: { "content-type": "application/pdf" },
        payload: Buffer.from("MZ\x90\x00spoofed executable"),
      });
      expect(exeRes.statusCode).toBe(400);
      expect(exeRes.json().error.code).toBe("DISALLOWED_FILE_SIGNATURE");

      const htmlRes = await app.inject({
        method: "PUT",
        url: `/storage/upload/tenant-1/project-1/payload.html?expires=${validExpires}&signature=${validSig}`,
        headers: { "content-type": "text/html" },
        payload: Buffer.from("<html><script>alert(1)</script></html>"),
      });
      expect(htmlRes.statusCode).toBe(400);
      expect(htmlRes.json().error.code).toBe("UNSUPPORTED_FILE_TYPE");

      const svgRes = await app.inject({
        method: "PUT",
        url: `/storage/upload/tenant-1/project-1/diagram.svg?expires=${validExpires}&signature=${validSig}`,
        headers: { "content-type": "image/svg+xml" },
        payload: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
        ),
      });
      expect(svgRes.statusCode).toBe(400);
      expect(svgRes.json().error.code).toBe("DISALLOWED_FILE_SIGNATURE");

      const eicarRes = await app.inject({
        method: "PUT",
        url: `/storage/upload/tenant-1/project-1/notes.txt?expires=${validExpires}&signature=${validSig}`,
        headers: { "content-type": "text/plain" },
        payload: Buffer.from(
          "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
        ),
      });
      expect(eicarRes.statusCode).toBe(422);
      expect(eicarRes.json().error.code).toBe("MALWARE_DETECTED");
      expect(storageService.saveStream).not.toHaveBeenCalled();
    });

    it("rejects unauthenticated upload without signature with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "PUT",
        url: `/storage/upload/${uploadKey}`,
        payload: "some payload",
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("UNAUTHORIZED");
      expect(storageService.saveStream).not.toHaveBeenCalled();
    });

    it("rejects path traversal attempt with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "PUT",
        url: "/storage/upload/folder/..%2fmalicious.sh",
        payload: "malicious code",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_PATH");
      expect(storageService.saveStream).not.toHaveBeenCalled();
    });
  });

  // 5. DELETE /storage/local/*
  describe("DELETE /storage/local/*", () => {
    const deleteKey = "tenant-1/temp-file.txt";

    it("deletes existing file with valid presigned signature and returns 204 No Content", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.deleteFile).mockResolvedValueOnce(true);

      const response = await app.inject({
        method: "DELETE",
        url: `/storage/local/${deleteKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(204);
      expect(storageService.deleteFile).toHaveBeenCalledWith(deleteKey);
    });

    it("rejects DELETE without signature or auth with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: `/storage/local/${deleteKey}`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("UNAUTHORIZED");
      expect(storageService.deleteFile).not.toHaveBeenCalled();
    });

    it("returns 404 when attempting to delete non-existent file with valid signature", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(false);

      const response = await app.inject({
        method: "DELETE",
        url: `/storage/local/${deleteKey}?expires=${validExpires}&signature=${validSig}`,
      });

      expect(response.statusCode).toBe(404);
      expect(storageService.deleteFile).not.toHaveBeenCalled();
    });

    it("returns 400 Bad Request on path traversal attempt in DELETE", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: "/storage/local/folder/..%2fpasswd",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_PATH");
      expect(storageService.deleteFile).not.toHaveBeenCalled();
    });
  });
});
