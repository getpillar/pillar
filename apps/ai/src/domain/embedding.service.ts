import { prisma, tenantContext, withTenantRls } from "@pillar/database";
import { pillarAIConfig } from "@pillar/config";
import { logger } from "../common/logger.js";
import { llmCircuitBreaker } from "../common/circuit-breaker.js";
import type { DocumentSearchResult } from "@pillar/shared";

/**
 * Default vector dimension when not overridden by configuration.
 * text-embedding-004 defaults to 768 dimensions.
 */
export const DEFAULT_VECTOR_DIMENSION =
  pillarAIConfig.embeddingDimension ?? 768;

/**
 * Timeout in milliseconds for embedding API requests.
 */
const EMBEDDING_TIMEOUT_MS = 10000;

/**
 * Maximum retries for transient embedding API failures (429, 5xx).
 */
const MAX_EMBEDDING_RETRIES = 1;

/**
 * Maximum batch size for single API request to avoid payload limits.
 */
const MAX_BATCH_SIZE = 32;

/**
 * Splits document content into overlapping semantic text chunks.
 */
export function chunkDocumentText(
  content: string,
  chunkSize = 500,
  overlap = 50,
): string[] {
  if (!content || content.trim().length === 0) {
    return [];
  }

  const cleaned = content.replace(/\r\n/g, "\n").trim();
  if (cleaned.length <= chunkSize) {
    return [cleaned];
  }

  const chunks: string[] = [];
  let startIndex = 0;

  while (startIndex < cleaned.length) {
    let endIndex = startIndex + chunkSize;

    if (endIndex < cleaned.length) {
      // Find a natural sentence or paragraph break near endIndex
      const lastPeriod = cleaned.lastIndexOf(".", endIndex);
      const lastNewline = cleaned.lastIndexOf("\n", endIndex);
      const breakPoint = Math.max(lastPeriod, lastNewline);

      if (breakPoint > startIndex + Math.floor(chunkSize / 2)) {
        endIndex = breakPoint + 1;
      }
    } else {
      endIndex = cleaned.length;
    }

    const chunk = cleaned.slice(startIndex, endIndex).trim();
    if (chunk.length > 0) {
      chunks.push(chunk);
    }

    if (endIndex >= cleaned.length) {
      break;
    }

    startIndex = Math.max(startIndex + 1, endIndex - overlap);
  }

  return chunks;
}

/**
 * Computes cosine similarity score between two dense vectors.
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA || !vecB || vecA.length !== vecB.length || vecA.length === 0) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i] ?? 0;
    const b = vecB[i] ?? 0;
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, Number(similarity.toFixed(4))));
}

/**
 * Generates a deterministic normalized fallback vector when no API key is available.
 * Used for offline development and local unit testing.
 */
function generateDeterministicVector(
  text: string,
  dimension: number,
): number[] {
  const vec = new Array<number>(dimension).fill(0);
  if (!text || text.trim().length === 0) {
    return vec;
  }

  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 1);

  if (words.length === 0) {
    return vec;
  }

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;

    let hash = 0;
    for (let c = 0; c < word.length; c++) {
      hash = (hash << 5) - hash + word.charCodeAt(c);
      hash |= 0;
    }
    const idx = Math.abs(hash) % dimension;
    vec[idx] = (vec[idx] ?? 0) + 1.0;

    if (i < words.length - 1) {
      const nextWord = words[i + 1];
      if (nextWord) {
        const bigram = `${word}_${nextWord}`;
        let bHash = 0;
        for (let c = 0; c < bigram.length; c++) {
          bHash = (bHash << 5) - bHash + bigram.charCodeAt(c);
          bHash |= 0;
        }
        const bIdx = Math.abs(bHash) % dimension;
        vec[bIdx] = (vec[bIdx] ?? 0) + 0.5;
      }
    }
  }

  let sumSq = 0;
  for (let i = 0; i < dimension; i++) {
    const val = vec[i] ?? 0;
    sumSq += val * val;
  }

  if (sumSq > 0) {
    const norm = Math.sqrt(sumSq);
    for (let i = 0; i < dimension; i++) {
      vec[i] = Number(((vec[i] ?? 0) / norm).toFixed(6));
    }
  }

  return vec;
}

/**
 * Estimates USD cost for an embedding call based on provider and token usage.
 */
function estimateEmbeddingCost(
  provider: string,
  model: string,
  totalCharacters: number,
  estimatedTokens: number,
): number {
  if (provider === "google" || model.includes("text-embedding-004")) {
    // Google text-embedding-004: ~$0.00002 per 1,000 characters
    return Number(((totalCharacters / 1000) * 0.00002).toFixed(6));
  }
  // OpenAI text-embedding-3-small: $0.02 per 1M tokens ($0.00000002 per token)
  return Number((estimatedTokens * 0.00000002).toFixed(6));
}

/**
 * Calls Google Generative Language Embedding API (text-embedding-004).
 */
async function callGoogleEmbeddingApi(
  texts: string[],
  model: string,
  dimension: number,
  apiKey: string,
): Promise<number[][]> {
  const isBatch = texts.length > 1;
  const endpoint = isBatch
    ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents?key=${apiKey}`
    : `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${apiKey}`;

  const requestBody = isBatch
    ? {
        requests: texts.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
          outputDimensionality: dimension,
        })),
      }
    : {
        model: `models/${model}`,
        content: { parts: [{ text: texts[0] ?? "" }] },
        outputDimensionality: dimension,
      };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_EMBEDDING_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      EMBEDDING_TIMEOUT_MS,
    );

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        const status = response.status;
        const err = new Error(
          `Google Embedding API failed (${status}): ${errorText || response.statusText}`,
        );

        if (
          (status === 429 || status >= 500) &&
          attempt < MAX_EMBEDDING_RETRIES
        ) {
          lastError = err;
          await new Promise((resolve) =>
            setTimeout(resolve, 500 * (attempt + 1)),
          );
          continue;
        }

        throw err;
      }

      const data = (await response.json()) as {
        embedding?: { values: number[] };
        embeddings?: Array<{ values: number[] }>;
      };

      if (isBatch) {
        return (data.embeddings ?? []).map((e) => e.values ?? []);
      }
      return [data.embedding?.values ?? []];
    } catch (err: unknown) {
      lastError = err as Error;
      if (
        attempt < MAX_EMBEDDING_RETRIES &&
        (err as Error).name !== "AbortError"
      ) {
        await new Promise((resolve) =>
          setTimeout(resolve, 500 * (attempt + 1)),
        );
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError ?? new Error("Embedding request failed after retries");
}

/**
 * Calls OpenAI Embedding API (text-embedding-3-small/large).
 */
async function callOpenAiEmbeddingApi(
  texts: string[],
  model: string,
  dimension: number,
  apiKey: string,
): Promise<number[][]> {
  const endpoint = "https://api.openai.com/v1/embeddings";

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_EMBEDDING_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      EMBEDDING_TIMEOUT_MS,
    );

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          input: texts,
          dimensions: dimension,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        const status = response.status;
        const err = new Error(
          `OpenAI Embedding API failed (${status}): ${errorText || response.statusText}`,
        );

        if (
          (status === 429 || status >= 500) &&
          attempt < MAX_EMBEDDING_RETRIES
        ) {
          lastError = err;
          await new Promise((resolve) =>
            setTimeout(resolve, 500 * (attempt + 1)),
          );
          continue;
        }

        throw err;
      }

      const data = (await response.json()) as {
        data: Array<{ embedding: number[]; index: number }>;
      };

      const sorted = [...(data.data ?? [])].sort((a, b) => a.index - b.index);
      return sorted.map((d) => d.embedding);
    } catch (err: unknown) {
      lastError = err as Error;
      if (
        attempt < MAX_EMBEDDING_RETRIES &&
        (err as Error).name !== "AbortError"
      ) {
        await new Promise((resolve) =>
          setTimeout(resolve, 500 * (attempt + 1)),
        );
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError ?? new Error("OpenAI embedding request failed after retries");
}

export interface GenerateEmbeddingOptions {
  tenantId?: string;
  projectId?: string;
}

/**
 * Generates normalized dense semantic embedding vectors for a batch of text strings.
 */
export async function generateEmbeddings(
  texts: string[],
  options?: GenerateEmbeddingOptions,
): Promise<number[][]> {
  if (!texts || texts.length === 0) {
    return [];
  }

  const dimension = pillarAIConfig.embeddingDimension ?? 768;
  const model = pillarAIConfig.embeddingModel ?? "text-embedding-004";
  const provider = pillarAIConfig.llmProvider ?? "google";
  const apiKey = pillarAIConfig.apiKey;

  const totalCharacters = texts.reduce((acc, t) => acc + (t ? t.length : 0), 0);
  const estimatedTokens = Math.ceil(totalCharacters / 4);
  const startTime = Date.now();

  // TYPE-CAST-REASON: Inspecting mock function state in unit test environments
  const isMockedFetch =
    typeof globalThis.fetch === "function" &&
    Boolean(
      (globalThis.fetch as unknown as { _isMockFunction?: boolean })
        ._isMockFunction ||
      (globalThis.fetch as unknown as { mock?: unknown }).mock,
    );

  const hasValidApiKey = Boolean(
    apiKey &&
    apiKey.trim().length > 0 &&
    !apiKey.startsWith("your-") &&
    apiKey !== "placeholder",
  );

  // If no valid API key and fetch is not mocked, use deterministic fallback
  if (!hasValidApiKey && !isMockedFetch) {
    logger.debug(
      { textCount: texts.length, dimension },
      "[EmbeddingService] Using deterministic fallback vectors (no API key configured)",
    );
    return texts.map((t) => generateDeterministicVector(t, dimension));
  }

  // Chunk into batches if exceeding MAX_BATCH_SIZE
  const batches: string[][] = [];
  for (let i = 0; i < texts.length; i += MAX_BATCH_SIZE) {
    batches.push(texts.slice(i, i + MAX_BATCH_SIZE));
  }

  const effectiveApiKey = apiKey || "mock-api-key";
  const allVectors: number[][] = [];

  for (const batch of batches) {
    const batchVectors = await llmCircuitBreaker.execute(async () => {
      if (provider === "openai" || model.startsWith("text-embedding-3")) {
        return callOpenAiEmbeddingApi(batch, model, dimension, effectiveApiKey);
      } else {
        return callGoogleEmbeddingApi(batch, model, dimension, effectiveApiKey);
      }
    });
    allVectors.push(...batchVectors);
  }

  const durationMs = Date.now() - startTime;
  const estimatedCostUsd = estimateEmbeddingCost(
    provider,
    model,
    totalCharacters,
    estimatedTokens,
  );

  logger.info(
    {
      tenantId: options?.tenantId,
      projectId: options?.projectId,
      model,
      provider,
      dimension,
      batchSize: texts.length,
      totalCharacters,
      estimatedTokens,
      estimatedCostUsd,
      durationMs,
    },
    "[EmbeddingService] Successfully generated neural embeddings",
  );

  return allVectors;
}

/**
 * Generates a normalized dense semantic embedding vector for a single text string.
 */
export async function generateEmbedding(
  text: string,
  options?: GenerateEmbeddingOptions,
): Promise<number[]> {
  const dimension = pillarAIConfig.embeddingDimension ?? 768;
  if (!text || text.trim().length === 0) {
    return new Array<number>(dimension).fill(0);
  }
  const [vector] = await generateEmbeddings([text], options);
  return vector ?? new Array<number>(dimension).fill(0);
}

export interface IngestDocumentParams {
  tenantId: string;
  projectId?: string;
  documentId: string;
  documentName: string;
  documentType?: string;
  content: string;
}

/**
 * Ingests document content by chunking, batch embedding, and persisting vectors in Prisma database.
 */
export async function ingestDocumentChunks(
  params: IngestDocumentParams,
): Promise<{ chunksIngested: number }> {
  const {
    tenantId,
    projectId,
    documentId,
    documentName,
    documentType = "general",
    content,
  } = params;

  return tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), tenantId },
    async () => {
      // Clear existing embeddings for this document to allow clean re-indexing
      await prisma.documentEmbedding.deleteMany({
        where: { tenantId, documentId },
      });

      const chunks = chunkDocumentText(content);
      if (chunks.length === 0) {
        return { chunksIngested: 0 };
      }

      // Batch embed all chunks in high-throughput batches
      const vectors = await generateEmbeddings(chunks, {
        tenantId,
        projectId,
      });

      const defaultDimension = pillarAIConfig.embeddingDimension ?? 768;
      const records = chunks.map((chunk, index) => {
        const vector =
          vectors[index] ?? new Array<number>(defaultDimension).fill(0);
        return {
          tenantId,
          projectId: projectId || null,
          documentId,
          documentName,
          documentType,
          chunkIndex: index,
          content: chunk,
          vector,
        };
      });

      await prisma.documentEmbedding.createMany({
        data: records,
      });

      logger.info(
        {
          tenantId,
          projectId,
          documentId,
          documentName,
          chunksCount: chunks.length,
        },
        "[RAG Embedding] Successfully ingested document chunks and vectors",
      );

      return { chunksIngested: chunks.length };
    },
  );
}

export interface SearchDocumentsParams {
  tenantId: string;
  projectId?: string;
  allowedProjectIds?: string[];
  query: string;
  documentType?: string;
  limit?: number;
  minScore?: number;
}

interface PgVectorSearchResult {
  documentId: string;
  documentName: string;
  documentType: string;
  chunkIndex: number;
  content: string;
  score: number;
}

/**
 * Queries tenant document chunk embeddings using vector cosine similarity.
 * Utilizes PostgreSQL native pgvector with HNSW cosine distance (<=>) for sub-50ms in-database vector search.
 * Gracefully falls back to explicit-limit findMany calculation if pgvector query is unavailable.
 */
export async function searchDocumentVectors(
  params: SearchDocumentsParams,
): Promise<DocumentSearchResult[]> {
  const {
    tenantId,
    projectId,
    allowedProjectIds,
    query,
    documentType,
    limit = 5,
    minScore = 0.05,
  } = params;

  const effectiveAllowedProjectIds =
    allowedProjectIds ?? tenantContext.getStore()?.allowedProjectIds;

  if (effectiveAllowedProjectIds !== undefined) {
    if (effectiveAllowedProjectIds.length === 0) {
      return [];
    }
    if (projectId && !effectiveAllowedProjectIds.includes(projectId)) {
      return [];
    }
  }

  const queryVector = await generateEmbedding(query, { tenantId, projectId });

  // 1. Attempt Native PostgreSQL pgvector search
  try {
    const vectorStr = `[${queryVector.join(",")}]`;
    const sqlParams: unknown[] = [vectorStr, tenantId];
    let paramIndex = 3;

    let sql = `
      SELECT
        "documentId",
        "documentName",
        "documentType",
        "chunkIndex",
        "content",
        (1 - ("embedding" <=> $1::vector))::float AS score
      FROM "document_embeddings"
      WHERE "tenantId" = $2
        AND "embedding" IS NOT NULL
    `;

    if (projectId) {
      sql += ` AND "projectId" = $${paramIndex++}`;
      sqlParams.push(projectId);
    } else if (effectiveAllowedProjectIds !== undefined) {
      sql += ` AND "projectId" = ANY($${paramIndex++}::text[])`;
      sqlParams.push(effectiveAllowedProjectIds);
    }

    if (documentType && documentType !== "all") {
      sql += ` AND "documentType" = $${paramIndex++}`;
      sqlParams.push(documentType);
    }

    if (minScore > 0) {
      sql += ` AND (1 - ("embedding" <=> $1::vector)) >= $${paramIndex++}`;
      sqlParams.push(minScore);
    }

    sql += ` ORDER BY "embedding" <=> $1::vector ASC LIMIT $${paramIndex++}`;
    sqlParams.push(limit);

    const rows = await withTenantRls(tenantId, async (tx) =>
      tx.$queryRawUnsafe<PgVectorSearchResult[]>(sql, ...sqlParams),
    );

    if (Array.isArray(rows)) {
      return rows.map((r) => ({
        documentId: r.documentId,
        documentName: r.documentName,
        documentType: r.documentType,
        chunkIndex: r.chunkIndex,
        content: r.content,
        score: Number(r.score),
      }));
    }
  } catch (error) {
    logger.warn(
      { err: error, tenantId, projectId },
      "Native pgvector similarity search failed; executing in-memory fallback",
    );
  }

  // 2. Fallback in-memory search with explicit take limit to prevent silent 500-chunk pagination clamp
  const where: Record<string, unknown> = { tenantId };
  if (projectId) {
    where.projectId = projectId;
  } else if (effectiveAllowedProjectIds !== undefined) {
    where.projectId = { in: effectiveAllowedProjectIds };
  }
  if (documentType && documentType !== "all") {
    where.documentType = documentType;
  }

  const candidates = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), tenantId },
    () =>
      prisma.documentEmbedding.findMany({
        where,
        select: {
          documentId: true,
          documentName: true,
          documentType: true,
          chunkIndex: true,
          content: true,
          vector: true,
        },
        take: Math.max(limit * 50, 2000), // Explicit take to bypass 500-chunk paginationSafetyMiddleware clamp
      }),
  );

  const scoredResults: DocumentSearchResult[] = candidates
    .map((candidate) => {
      const score = cosineSimilarity(queryVector, candidate.vector);
      return {
        documentId: candidate.documentId,
        documentName: candidate.documentName,
        documentType: candidate.documentType,
        chunkIndex: candidate.chunkIndex,
        content: candidate.content,
        score,
      };
    })
    .filter((res) => res.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scoredResults;
}
