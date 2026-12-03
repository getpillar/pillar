/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Readable } from "node:stream";
import * as DocumentService from "@/modules/documents/services/document.service";
import { storageService } from "@/common/services/storage.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    document: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    documentVersion: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/common/services/storage.service", () => ({
  storageService: {
    saveFile: vi.fn(),
    getFileStream: vi.fn(),
    fileExists: vi.fn(),
    deleteFile: vi.fn(),
  },
}));

describe("Document Storage Service", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("uploadDocumentFile", () => {
    it("should stream binary file to storage and record document + version in Prisma", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.document.create).mockResolvedValue({
        id: "doc-1",
        tenantId,
        projectId,
        name: "Building_Plan.pdf",
        type: "blueprint",
        version: 1,
      } as any);

      vi.mocked(storageService.saveFile).mockResolvedValue({
        storagePath: "tenant-1/proj-1/doc-1/v1_Building_Plan.pdf",
        sizeBytes: 1024500,
      });

      vi.mocked(prisma.documentVersion.create).mockResolvedValue({
        id: "ver-1",
        documentId: "doc-1",
        versionNumber: 1,
      } as any);

      vi.mocked(prisma.document.update).mockResolvedValue({
        id: "doc-1",
        tenantId,
        projectId,
        name: "Building_Plan.pdf",
        type: "blueprint",
        version: 1,
        storagePath: "tenant-1/proj-1/doc-1/v1_Building_Plan.pdf",
        sizeBytes: BigInt(1024500),
      } as any);

      const fakeStream = Readable.from(["%PDF-1.4\nfake pdf content"]);

      const result = await DocumentService.uploadDocumentFile({
        tenantId,
        userId,
        projectId,
        name: "Building_Plan.pdf",
        type: "blueprint",
        filename: "Building_Plan.pdf",
        mimetype: "application/pdf",
        stream: fakeStream,
      });

      expect(result.data).toBeDefined();
      expect(storageService.saveFile).toHaveBeenCalledWith({
        tenantId,
        projectId,
        documentId: "doc-1",
        versionNumber: 1,
        fileName: "Building_Plan.pdf",
        stream: expect.anything(),
        mimeType: "application/pdf",
      });
      expect(prisma.documentVersion.create).toHaveBeenCalled();
    });

    it("should reject spoofed executable magic bytes before creating Document or calling saveFile", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);

      const spoofedExeStream = Readable.from([
        Buffer.from("MZ\x90\x00not actually a pdf"),
      ]);

      await expect(
        DocumentService.uploadDocumentFile({
          tenantId,
          userId,
          projectId,
          name: "Trojan.pdf",
          type: "blueprint",
          filename: "Trojan.pdf",
          mimetype: "application/pdf",
          stream: spoofedExeStream,
        }),
      ).rejects.toThrow(/executable/i);

      expect(prisma.document.create).not.toHaveBeenCalled();
      expect(storageService.saveFile).not.toHaveBeenCalled();
    });
  });

  describe("getDocumentFileStream", () => {
    it("should return read stream for requested document file", async () => {
      vi.mocked(prisma.document.findFirst).mockResolvedValue({
        id: "doc-1",
        tenantId,
        name: "Contract.pdf",
        mimeType: "application/pdf",
        storagePath: "tenant-1/proj-1/doc-1/v1_Contract.pdf",
        sizeBytes: BigInt(5000),
      } as any);

      vi.mocked(storageService.fileExists).mockResolvedValue(true);
      const fakeReadStream = Readable.from(["pdf binary data"]) as any;
      vi.mocked(storageService.getFileStream).mockReturnValue(fakeReadStream);

      const result = await DocumentService.getDocumentFileStream({
        id: "doc-1",
        tenantId,
      });

      expect(result.data).toBeDefined();
      expect(result.data?.filename).toBe("Contract.pdf");
      expect(result.data?.mimeType).toBe("application/pdf");
      expect(result.data?.stream).toBe(fakeReadStream);
    });

    it("should return PHYSICAL_FILE_MISSING error if physical file is deleted on disk", async () => {
      vi.mocked(prisma.document.findFirst).mockResolvedValue({
        id: "doc-1",
        tenantId,
        name: "Contract.pdf",
        storagePath: "tenant-1/proj-1/doc-1/v1_Contract.pdf",
      } as any);

      vi.mocked(storageService.fileExists).mockResolvedValue(false);

      const result = await DocumentService.getDocumentFileStream({
        id: "doc-1",
        tenantId,
      });

      expect(result.error).toBe("PHYSICAL_FILE_MISSING");
    });
  });

  describe("deleteDocument", () => {
    it("should soft delete document and invalidate cache", async () => {
      vi.mocked(prisma.document.findFirst).mockResolvedValue({
        id: "doc-1",
        tenantId,
        storagePath: "path/v1.pdf",
        deletedAt: null,
      } as any);

      vi.mocked(prisma.document.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      const result = await DocumentService.deleteDocument("doc-1", tenantId);

      expect(result.data).toBe(true);
      expect(prisma.document.updateMany).toHaveBeenCalledWith({
        where: { id: "doc-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });
  });
});
