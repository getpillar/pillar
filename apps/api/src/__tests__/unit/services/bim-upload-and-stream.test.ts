/* eslint-disable @typescript-eslint/no-explicit-any */
import { Readable } from "node:stream";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { storageService } from "@/common/services/storage.service.js";
import {
  uploadBimModelFile,
  getBimModelFileStream,
} from "@/modules/bim/services/bim.service.js";
import {
  validateFileSignatureAndType,
  UploadSecurityError,
} from "@/common/utils/upload-security.util.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: { findFirst: vi.fn() },
    bimModel: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    bimClash: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    activityLog: { create: vi.fn() },
    tenantStorageUsage: { findUnique: vi.fn().mockResolvedValue(null) },
  },
  dbEventEmitter: { emit: vi.fn() },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("[PROD-01] BIM Model Upload, Magic-Byte Security & Streaming", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";
  const userId = "33333333-3333-3333-3333-333333333333";

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  describe("upload-security.util glTF / GLB validation", () => {
    it("accepts valid binary .glb starting with glTF magic header", () => {
      const glbHeader = Buffer.alloc(16);
      glbHeader.write("glTF", 0, "ascii");
      glbHeader.writeUInt32LE(2, 4);
      glbHeader.writeUInt32LE(16, 8);

      const resolvedMime = validateFileSignatureAndType({
        filename: "structural-bay.glb",
        contentType: "model/gltf-binary",
        headerBuffer: glbHeader,
      });

      expect(resolvedMime).toBe("model/gltf-binary");
    });

    it("rejects spoofed .glb without glTF binary header", () => {
      expect(() =>
        validateFileSignatureAndType({
          filename: "fake.glb",
          contentType: "model/gltf-binary",
          headerBuffer: Buffer.from("NOT_A_GLB_BINARY_HEADER"),
        }),
      ).toThrowError(UploadSecurityError);
    });

    it("accepts valid JSON .gltf and rejects HTML disguised as .gltf", () => {
      const mime = validateFileSignatureAndType({
        filename: "scene.gltf",
        contentType: "model/gltf+json",
        headerBuffer: Buffer.from('{"asset":{"version":"2.0"}}'),
      });
      expect(mime).toBe("model/gltf+json");

      expect(() =>
        validateFileSignatureAndType({
          filename: "evil.gltf",
          contentType: "application/json",
          headerBuffer: Buffer.from("<html><script>alert(1)</script></html>"),
        }),
      ).toThrowError(UploadSecurityError);
    });
  });

  describe("BimService.uploadBimModelFile", () => {
    it("streams validated .glb to StorageService, stores storage:// URI, and resolves signed URL", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as any);
      vi.spyOn(storageService, "saveFile").mockResolvedValue({
        storagePath: `${tenantId}/${projectId}/bim-abc/v2_bay.glb`,
        sizeBytes: 256,
      });
      vi.spyOn(storageService, "resolveDocumentUrl").mockResolvedValue(
        "/api/v1/storage/local/signed-bay.glb",
      );
      vi.mocked(prisma.bimModel.create).mockResolvedValue({
        id: "model-uuid",
        tenantId,
        projectId,
        name: "Structural Bay",
        fileUrl: `storage://${tenantId}/${projectId}/bim-abc/v2_bay.glb`,
        version: 2,
        urn: null,
        uploadedBy: userId,
      } as any);

      const validGlb = Buffer.alloc(24);
      validGlb.write("glTF", 0, "ascii");
      validGlb.writeUInt32LE(2, 4);
      validGlb.writeUInt32LE(24, 8);

      const result = await uploadBimModelFile({
        projectId,
        tenantId,
        userId,
        name: "Structural Bay",
        version: 2,
        filename: "bay.glb",
        mimetype: "model/gltf-binary",
        stream: Readable.from([validGlb]),
      });

      expect(result).not.toHaveProperty("error");
      expect((result as { data: { fileUrl: string } }).data.fileUrl).toBe(
        "/api/v1/storage/local/signed-bay.glb",
      );
      expect(storageService.saveFile).toHaveBeenCalledTimes(1);
    });

    it("rejects non-BIM file extensions such as .pdf", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as any);

      await expect(
        uploadBimModelFile({
          projectId,
          tenantId,
          userId,
          filename: "drawing.pdf",
          mimetype: "application/pdf",
          stream: Readable.from([Buffer.from("%PDF-1.4\n")]),
        }),
      ).rejects.toThrowError(UploadSecurityError);
    });
  });

  describe("BimService.getBimModelFileStream", () => {
    it("streams managed storage:// .glb file with model/gltf-binary mime type", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: "model-1",
        name: "Bay GLB",
        fileUrl: `storage://${tenantId}/${projectId}/bim-1/v1_bay.glb`,
      } as any);
      vi.spyOn(storageService, "fileExists").mockResolvedValue(true);
      vi.spyOn(storageService, "getFileMetadata").mockResolvedValue({
        sizeBytes: 128,
      });
      const fakeStream = Readable.from([Buffer.from("glTF")]);
      vi.spyOn(storageService, "getFileStream").mockResolvedValue(fakeStream);

      const result = await getBimModelFileStream("model-1", tenantId);

      expect("data" in result).toBe(true);
      if ("data" in result && result.data) {
        expect(result.data.filename).toBe("v1_bay.glb");
        expect(result.data.mimeType).toBe("model/gltf-binary");
        expect(result.data.sizeBytes).toBe(128);
      }
    });

    it("returns EXTERNAL_URL for unmanaged HTTPS model links", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: "model-2",
        name: "CDN GLB",
        fileUrl: "https://cdn.example.com/models/tower.glb",
      } as any);

      const result = await getBimModelFileStream("model-2", tenantId);

      expect(result).toEqual({
        error: "EXTERNAL_URL",
        externalUrl: "https://cdn.example.com/models/tower.glb",
      });
    });
  });
});
