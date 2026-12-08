import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  chunkDocumentText,
  generateEmbedding,
  generateEmbeddings,
  cosineSimilarity,
  searchDocumentVectors,
  DEFAULT_VECTOR_DIMENSION,
} from "../domain/embedding.service.js";
import { basePrisma, prisma, tenantContext } from "@pillar/database";

describe("Document RAG & Vector Search Unit Tests (Phase 1 Task 1.1)", () => {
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

  it("should generate a 768-dimensional normalized vector embedding", async () => {
    const sampleText =
      "Section 03300 Cast-in-Place Concrete specification terms and submittal rules";
    const vec = await generateEmbedding(sampleText);

    expect(vec).toHaveLength(DEFAULT_VECTOR_DIMENSION);
    expect(vec).toHaveLength(768);

    // Verify L2 norm is ~1.0
    let sumSq = 0;
    for (const val of vec) {
      sumSq += val * val;
    }
    expect(Math.sqrt(sumSq)).toBeCloseTo(1.0, 3);
  });

  it("should compute high cosine similarity for matching content vectors", async () => {
    const vecA = await generateEmbedding(
      "Structural steel fabrication tolerance",
    );
    const vecB = await generateEmbedding(
      "Structural steel fabrication tolerance",
    );
    const vecC = await generateEmbedding(
      "Unrelated accounting audit payroll log",
    );

    const similarityIdentical = cosineSimilarity(vecA, vecB);
    const similarityDifferent = cosineSimilarity(vecA, vecC);

    expect(similarityIdentical).toBeCloseTo(1.0, 3);
    expect(similarityDifferent).toBeLessThan(similarityIdentical);
  });

  it("should batch generate embeddings for multiple chunks", async () => {
    const chunks = [
      "Concrete compressive strength specifications",
      "Steel beam fabrication tolerances",
      "HVAC ductwork installation standards",
    ];

    const vectors = await generateEmbeddings(chunks);

    expect(vectors).toHaveLength(3);
    expect(vectors[0]).toHaveLength(768);
    expect(vectors[1]).toHaveLength(768);
    expect(vectors[2]).toHaveLength(768);
  });

  it("should call Google Embedding API when fetch is invoked", async () => {
    const mockVector = new Array(768).fill(0.05);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        embedding: {
          values: mockVector,
        },
      }),
    } as unknown as Response);

    const vec = await generateEmbedding("Test structural specification query");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, requestInit] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain("generativelanguage.googleapis.com");
    expect(String(url)).toContain("text-embedding-004:embedContent");
    expect(requestInit?.method).toBe("POST");
    expect(vec).toEqual(mockVector);
  });

  it("should call Google Batch Embedding API for multi-chunk batches", async () => {
    const mockVectorA = new Array(768).fill(0.01);
    const mockVectorB = new Array(768).fill(0.02);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        embeddings: [{ values: mockVectorA }, { values: mockVectorB }],
      }),
    } as unknown as Response);

    const vecs = await generateEmbeddings(["Chunk 1", "Chunk 2"]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, requestInit] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain("batchEmbedContents");
    expect(JSON.parse(requestInit?.body as string).requests).toHaveLength(2);
    expect(vecs).toEqual([mockVectorA, mockVectorB]);
  });

  it("should retry on transient 500 error and succeed on second attempt", async () => {
    const mockVector = new Array(768).fill(0.03);

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "Temporary overload",
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          embedding: { values: mockVector },
        }),
      } as unknown as Response);

    const vec = await generateEmbedding("Retried text chunk");

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(vec).toEqual(mockVector);
  });

  it("should search document vectors with tenant isolation", async () => {
    const sampleVector = await generateEmbedding(
      "Concrete submittal requires 28-day cylinder compressive strength test report",
    );

    const failingQueryRaw = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("Database offline for unit test fallback"),
      );
    vi.spyOn(basePrisma, "$transaction").mockImplementation(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (fn: any) =>
        fn({
          $executeRaw: vi.fn().mockResolvedValue(1),
          $queryRawUnsafe: failingQueryRaw,
        }),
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

  it("should search document vectors via PostgreSQL native pgvector query when available", async () => {
    // Mock raw pgvector SQL query response
    const queryRawSpy = vi.fn().mockResolvedValueOnce([
      {
        documentId: "doc_pgv_1",
        documentName: "Structural Spec 05120.pdf",
        documentType: "spec",
        chunkIndex: 2,
        content:
          "High-strength structural bolts specification and torque requirements",
        score: 0.94,
      },
    ] as unknown as Array<{
      documentId: string;
      documentName: string;
      documentType: string;
      chunkIndex: number;
      content: string;
      score: number;
    }>);

    vi.spyOn(basePrisma, "$transaction").mockImplementation(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (fn: any) =>
        fn({
          $executeRaw: vi.fn().mockResolvedValue(1),
          $queryRawUnsafe: queryRawSpy,
        }),
    );

    const findManySpy = vi.spyOn(prisma.documentEmbedding, "findMany");

    const results = await searchDocumentVectors({
      tenantId: "tenant_pgv_test",
      projectId: "project_pgv_test",
      documentType: "spec",
      query: "structural bolt torque specifications",
      limit: 10,
      minScore: 0.2,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.documentId).toBe("doc_pgv_1");
    expect(results[0]?.score).toBe(0.94);

    expect(queryRawSpy).toHaveBeenCalledTimes(1);
    const [sqlQuery, ...sqlParams] = queryRawSpy.mock.calls[0]!;
    expect(sqlQuery).toContain('"embedding" <=> $1::vector');
    expect(sqlQuery).toContain('WHERE "tenantId" = $2');
    expect(sqlQuery).toContain('"projectId" = $3');
    expect(sqlQuery).toContain('"documentType" = $4');
    expect(sqlQuery).toContain(
      'ORDER BY "embedding" <=> $1::vector ASC LIMIT $6',
    );
    expect(sqlParams).toEqual([
      expect.stringMatching(/^\[.*\]$/),
      "tenant_pgv_test",
      "project_pgv_test",
      "spec",
      0.2,
      10,
    ]);

    // Verify findMany was NOT invoked, eliminating in-memory heap scanning
    expect(findManySpy).not.toHaveBeenCalled();
  });

  it("should fallback to in-memory cosine similarity with explicit take limit when pgvector raw query throws", async () => {
    const sampleVector = await generateEmbedding(
      "Sample fallback spec content",
    );

    const failingQueryRaw = vi
      .fn()
      .mockRejectedValueOnce(
        new Error(
          'relation "document_embeddings" does not have column "embedding"',
        ),
      );
    vi.spyOn(basePrisma, "$transaction").mockImplementation(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (fn: any) =>
        fn({
          $executeRaw: vi.fn().mockResolvedValue(1),
          $queryRawUnsafe: failingQueryRaw,
        }),
    );

    const findManySpy = vi
      .spyOn(prisma.documentEmbedding, "findMany")
      .mockResolvedValueOnce([
        {
          documentId: "doc_fallback_1",
          documentName: "Fallback Spec.pdf",
          documentType: "spec",
          chunkIndex: 0,
          content: "Sample fallback spec content",
          vector: sampleVector,
        },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.documentEmbedding.findMany>
      >);

    const results = await searchDocumentVectors({
      tenantId: "tenant_fallback_test",
      query: "Sample fallback spec content",
      limit: 5,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.documentId).toBe("doc_fallback_1");
    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: "tenant_fallback_test" },
        take: 2000, // Explicit limit ensures paginationSafetyMiddleware doesn't silently clamp to 500
      }),
    );
  });

  describe("SEC-06: Project-Scoped Vector RAG Isolation", () => {
    it("restricts native pgvector SQL query to allowedProjectIds when projectId is omitted inside user tenantContext", async () => {
      const queryRawSpy = vi.fn().mockResolvedValueOnce([
        {
          documentId: "doc_scoped_1",
          documentName: "Assigned Project Spec.pdf",
          documentType: "spec",
          chunkIndex: 0,
          content: "Assigned project concrete curing requirement",
          score: 0.91,
        },
      ]);

      vi.spyOn(basePrisma, "$transaction").mockImplementation(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (fn: any) =>
          fn({
            $executeRaw: vi.fn().mockResolvedValue(1),
            $queryRawUnsafe: queryRawSpy,
          }),
      );

      const results = await tenantContext.run(
        {
          tenantId: "tenant_acl",
          userId: "user_mgr",
          allowedProjectIds: ["proj_a", "proj_b"],
        },
        () =>
          searchDocumentVectors({
            tenantId: "tenant_acl",
            query: "concrete curing",
            limit: 5,
          }),
      );

      expect(results).toHaveLength(1);
      expect(results[0]?.documentId).toBe("doc_scoped_1");
      expect(queryRawSpy).toHaveBeenCalledTimes(1);
      const [sqlQuery, ...sqlParams] = queryRawSpy.mock.calls[0]!;
      expect(sqlQuery).toContain('"projectId" = ANY($3::text[])');
      expect(sqlParams[2]).toEqual(["proj_a", "proj_b"]);
    });

    it("returns empty array immediately when requested projectId is outside allowedProjectIds", async () => {
      const txSpy = vi.spyOn(basePrisma, "$transaction");
      const findManySpy = vi.spyOn(prisma.documentEmbedding, "findMany");

      const results = await searchDocumentVectors({
        tenantId: "tenant_acl",
        projectId: "proj_unassigned",
        allowedProjectIds: ["proj_a"],
        query: "secret budget detail",
      });

      expect(results).toEqual([]);
      expect(txSpy).not.toHaveBeenCalled();
      expect(findManySpy).not.toHaveBeenCalled();
    });

    it("returns empty array immediately when user has zero allowedProjectIds", async () => {
      const txSpy = vi.spyOn(basePrisma, "$transaction");
      const findManySpy = vi.spyOn(prisma.documentEmbedding, "findMany");

      const results = await tenantContext.run(
        {
          tenantId: "tenant_acl",
          userId: "user_no_projects",
          allowedProjectIds: [],
        },
        () =>
          searchDocumentVectors({
            tenantId: "tenant_acl",
            query: "any spec",
          }),
      );

      expect(results).toEqual([]);
      expect(txSpy).not.toHaveBeenCalled();
      expect(findManySpy).not.toHaveBeenCalled();
    });

    it("applies projectId IN filter in Prisma fallback when pgvector raw query fails", async () => {
      const sampleVector = await generateEmbedding("Assigned project fallback");

      vi.spyOn(basePrisma, "$transaction").mockRejectedValueOnce(
        new Error("pgvector unavailable"),
      );
      const findManySpy = vi
        .spyOn(prisma.documentEmbedding, "findMany")
        .mockResolvedValueOnce([
          {
            documentId: "doc_fb_scoped",
            documentName: "Assigned.pdf",
            documentType: "spec",
            chunkIndex: 0,
            content: "Assigned project fallback",
            vector: sampleVector,
          },
        ] as unknown as Awaited<
          ReturnType<typeof prisma.documentEmbedding.findMany>
        >);

      const results = await searchDocumentVectors({
        tenantId: "tenant_acl",
        allowedProjectIds: ["proj_a", "proj_b"],
        query: "Assigned project fallback",
      });

      expect(results).toHaveLength(1);
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant_acl",
            projectId: { in: ["proj_a", "proj_b"] },
          }),
        }),
      );
    });
  });
});
