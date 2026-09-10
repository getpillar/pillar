import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  extractDocumentContent,
  resolveStoredFilePath,
} from "../domain/document-extractor.service.js";
import {
  ingestDocumentChunks,
  DEFAULT_VECTOR_DIMENSION,
} from "../domain/embedding.service.js";
import { prisma } from "@pillar/database";

describe("Document Embedding Worker & Extractor Unit Tests (Phase 2 Task 2.4)", () => {
  let tempDir: string;

  beforeEach(() => {
    vi.restoreAllMocks();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "pillar-embed-test-"));
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("resolveStoredFilePath", () => {
    it("should return null for non-existent storage paths", () => {
      const resolved = resolveStoredFilePath("non/existent/path/file.pdf");
      expect(resolved).toBeNull();
    });

    it("should resolve file when UPLOADS_DIR environment variable is set", () => {
      const originalEnv = process.env.UPLOADS_DIR;
      try {
        process.env.UPLOADS_DIR = tempDir;
        const relativeFile = "tenant1/proj1/doc1/v1_test.txt";
        const fullPath = path.join(tempDir, relativeFile);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, "Hello world specification");

        const resolved = resolveStoredFilePath(relativeFile);
        expect(resolved).toBe(fullPath);
      } finally {
        process.env.UPLOADS_DIR = originalEnv;
      }
    });
  });

  describe("extractDocumentContent", () => {
    it("should extract UTF-8 plain text from text/markdown files", async () => {
      const originalEnv = process.env.UPLOADS_DIR;
      try {
        process.env.UPLOADS_DIR = tempDir;
        const relativeFile = "tenant1/proj1/doc1/v1_notes.md";
        const fullPath = path.join(tempDir, relativeFile);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(
          fullPath,
          "# Foundation Specification\n- Compressive strength: 4000 PSI\n- Slump: 4 inches",
        );

        const content = await extractDocumentContent({
          documentName: "notes.md",
          documentType: "spec",
          projectId: "proj1",
          storagePath: relativeFile,
          mimeType: "text/markdown",
          tags: ["concrete", "structural"],
          versionNumber: 1,
        });

        expect(content).toContain("=== DOCUMENT: notes.md ===");
        expect(content).toContain("Category: spec");
        expect(content).toContain("Compressive strength: 4000 PSI");
        expect(content).toContain("Tags: concrete, structural");
      } finally {
        process.env.UPLOADS_DIR = originalEnv;
      }
    });

    it("should fallback to rich contextual metadata when physical file is missing or binary", async () => {
      const content = await extractDocumentContent({
        documentName: "Architectural_Plan_Level_1.dwg",
        documentType: "blueprint",
        projectId: "proj-123",
        storagePath: "missing/path/plan.dwg",
        mimeType: "application/acad",
        tags: ["architectural", "level-1"],
        versionNumber: 2,
        changeNotes: "Updated egress door swing",
      });

      expect(content).toContain(
        "=== DOCUMENT: Architectural_Plan_Level_1.dwg ===",
      );
      expect(content).toContain("Category: blueprint");
      expect(content).toContain("Project: proj-123");
      expect(content).toContain("Version: v2");
      expect(content).toContain("Tags: architectural, level-1");
      expect(content).toContain("Notes: Updated egress door swing");
      expect(content).toContain("Classification: BLUEPRINT");
    });
  });

  describe("ingestDocumentChunks", () => {
    it("should delete existing embeddings and batch insert new chunk vectors", async () => {
      const deleteManySpy = vi
        // TYPE-CAST-REASON: Vitest mock for Prisma deleteMany
        .spyOn(prisma.documentEmbedding, "deleteMany")
        .mockResolvedValue({ count: 2 });

      const createManySpy = vi
        // TYPE-CAST-REASON: Vitest mock for Prisma createMany
        .spyOn(prisma.documentEmbedding, "createMany")
        .mockResolvedValue({ count: 1 });

      const result = await ingestDocumentChunks({
        tenantId: "tenant-abc",
        projectId: "proj-def",
        documentId: "doc-ghi",
        documentName: "Concrete Spec.pdf",
        documentType: "spec",
        content:
          "Section 03300 Cast-in-Place Concrete requires 28-day cylinder tests with compressive strength 4000 PSI.",
      });

      expect(result.chunksIngested).toBeGreaterThan(0);
      expect(deleteManySpy).toHaveBeenCalledWith({
        where: { tenantId: "tenant-abc", documentId: "doc-ghi" },
      });
      expect(createManySpy).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            tenantId: "tenant-abc",
            projectId: "proj-def",
            documentId: "doc-ghi",
            documentName: "Concrete Spec.pdf",
            documentType: "spec",
            vector: expect.any(Array),
          }),
        ]),
      });

      // Verify vector length matches default dimension
      const firstArg = createManySpy.mock.calls[0]?.[0];
      const dataArray = Array.isArray(firstArg?.data)
        ? firstArg.data
        : [firstArg?.data];
      const firstRecord = dataArray[0];
      expect(firstRecord?.vector).toHaveLength(DEFAULT_VECTOR_DIMENSION);
    });

    it("should return 0 chunks when content is empty", async () => {
      const deleteManySpy = vi
        .spyOn(prisma.documentEmbedding, "deleteMany")
        .mockResolvedValue({ count: 0 });

      const result = await ingestDocumentChunks({
        tenantId: "tenant-abc",
        documentId: "doc-empty",
        documentName: "empty.txt",
        content: "   ",
      });

      expect(result.chunksIngested).toBe(0);
      expect(deleteManySpy).toHaveBeenCalledWith({
        where: { tenantId: "tenant-abc", documentId: "doc-empty" },
      });
    });
  });
});
