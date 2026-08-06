import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  chunkDocumentText,
  generateEmbedding,
  cosineSimilarity,
  searchDocumentVectors,
} from "../domain/embedding.service.js";
import { prisma } from "@pillar/database";

describe("Document RAG & Vector Search Unit Tests (Phase 3 Task 1)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should chunk long text into overlapping chunks", () => {
    const longText = "Paragraph 1 describing foundation requirements. ".repeat(
      20,
    );
    const chunks = chunkDocumentText(longText, 200, 30);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0] && chunks[0].length).toBeLessThanOrEqual(250);
  });

  it("should generate a 128-dimensional normalized vector embedding", () => {
    const sampleText =
      "Section 03300 Cast-in-Place Concrete specification terms and submittal rules";
    const vec = generateEmbedding(sampleText);

    expect(vec).toHaveLength(128);

    // Verify L2 norm is ~1.0
    let sumSq = 0;
    for (const val of vec) {
      sumSq += val * val;
    }
    expect(Math.sqrt(sumSq)).toBeCloseTo(1.0, 3);
  });

  it("should compute high cosine similarity for matching content vectors", () => {
    const vecA = generateEmbedding("Structural steel fabrication tolerance");
    const vecB = generateEmbedding("Structural steel fabrication tolerance");
    const vecC = generateEmbedding("Unrelated accounting audit payroll log");

    const similarityIdentical = cosineSimilarity(vecA, vecB);
    const similarityDifferent = cosineSimilarity(vecA, vecC);

    expect(similarityIdentical).toBeCloseTo(1.0, 3);
    expect(similarityDifferent).toBeLessThan(similarityIdentical);
  });

  it("should search document vectors with tenant isolation", async () => {
    const sampleVector = generateEmbedding(
      "Concrete submittal requires 28-day cylinder compressive strength test report",
    );

    // TYPE-CAST-REASON: Partial mock for Prisma findMany selection
    vi.spyOn(prisma.documentEmbedding, "findMany").mockResolvedValue([
      {
        documentId: "doc_101",
        documentName: "Concrete Spec Section 03300.pdf",
        documentType: "spec",
        chunkIndex: 0,
        content:
          "Concrete submittal requires 28-day cylinder compressive strength test report",
        vector: sampleVector,
      },
    ] as unknown as Awaited<
      ReturnType<typeof prisma.documentEmbedding.findMany>
    >);

    const results = await searchDocumentVectors({
      tenantId: "tenant_xyz",
      query: "concrete compressive strength test report",
      limit: 5,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.documentId).toBe("doc_101");
    expect(results[0]?.score).toBeGreaterThan(0.5);
    expect(prisma.documentEmbedding.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "tenant_xyz",
        }),
      }),
    );
  });
});
