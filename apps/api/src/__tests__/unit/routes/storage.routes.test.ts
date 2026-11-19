/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import { Readable } from "node:stream";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { errorHandler } from "@/plugins/error.plugin.js";
import {
  storageRoutes,
  getMimeTypeFromFilename,
} from "@/modules/documents/routes/storage.routes.js";
import { storageService } from "@/common/services/storage.service.js";

// Mock storageService methods
vi.mock("@/common/services/storage.service.js", () => ({
  storageService: {
    fileExists: vi.fn(),
    getFileStream: vi.fn(),
    getFileMetadata: vi.fn(),
    saveStream: vi.fn(),
    deleteFile: vi.fn(),
    assertSafePath: vi.fn(),
    getBaseDir: vi.fn().mockReturnValue("/mock/uploads"),
  },
}));

describe("Local Storage Provider Routes Unit Test Suite (/storage)", () => {
  let app: any;

  beforeEach(async () => {
    vi.clearAllMocks();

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
    const testKey = "tenant-1/project-2/doc-3/v1_drawing.pdf";

    it("streams existing file with 200 OK and inline Content-Disposition", async () => {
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
        url: `/storage/local/${testKey}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
      expect(response.headers["content-disposition"]).toContain(
        'inline; filename="v1_drawing.pdf"',
      );
      expect(response.headers["content-length"]).toBe("1024");
      expect(response.body).toBe("file binary content chunk");
      expect(storageService.fileExists).toHaveBeenCalledWith(testKey);
      expect(storageService.getFileStream).toHaveBeenCalledWith(testKey);
    });

    it("uses attachment Content-Disposition when ?download=1 is provided", async () => {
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
        url: `/storage/local/${testKey}?download=true`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-disposition"]).toContain(
        'attachment; filename="v1_drawing.pdf"',
      );
    });

    it("returns 404 when file does not exist", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(false);

      const response = await app.inject({
        method: "GET",
        url: `/storage/local/${testKey}`,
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

  // ==========================================
  // 3. HEAD /storage/local/*
  // ==========================================
  describe("HEAD /storage/local/*", () => {
    const testKey = "tenant-1/photo.png";

    it("returns 200 with headers and empty body for existing file", async () => {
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
        url: `/storage/local/${testKey}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("image/png");
      expect(response.headers["content-length"]).toBe("2048");
      expect(response.body).toBe("");
    });

    it("returns 404 when file does not exist", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(false);

      const response = await app.inject({
        method: "HEAD",
        url: `/storage/local/${testKey}`,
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

  // ==========================================
  // 4. PUT & POST /storage/upload/* (Uploads)
  // ==========================================
  describe("PUT & POST /storage/upload/*", () => {
    const uploadKey = "tenant-1/project-1/contract.pdf";

    it("PUT saves raw binary stream and returns 201 Created", async () => {
      vi.mocked(storageService.saveStream).mockResolvedValueOnce({
        storagePath: uploadKey,
        sizeBytes: 1500,
      });

      const fileBuffer = Buffer.from("PDF file raw binary data");

      const response = await app.inject({
        method: "PUT",
        url: `/storage/upload/${uploadKey}`,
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

    it("POST saves uploaded content and returns 201 Created", async () => {
      vi.mocked(storageService.saveStream).mockResolvedValueOnce({
        storagePath: uploadKey,
        sizeBytes: 800,
      });

      const response = await app.inject({
        method: "POST",
        url: `/storage/upload/${uploadKey}`,
        headers: {
          "content-type": "text/plain",
        },
        payload: "Text file content",
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({
        success: true,
        data: {
          key: uploadKey,
          sizeBytes: 800,
          url: `/api/v1/storage/local/${uploadKey}`,
        },
      });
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

  // ==========================================
  // 5. DELETE /storage/local/*
  // ==========================================
  describe("DELETE /storage/local/*", () => {
    const testKey = "tenant-1/temp-file.txt";

    it("deletes existing file and returns 204 No Content", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(true);
      vi.mocked(storageService.deleteFile).mockResolvedValueOnce(true);

      const response = await app.inject({
        method: "DELETE",
        url: `/storage/local/${testKey}`,
      });

      expect(response.statusCode).toBe(204);
      expect(storageService.deleteFile).toHaveBeenCalledWith(testKey);
    });

    it("returns 404 when attempting to delete non-existent file", async () => {
      vi.mocked(storageService.fileExists).mockResolvedValueOnce(false);

      const response = await app.inject({
        method: "DELETE",
        url: `/storage/local/${testKey}`,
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
