import { prisma } from "@pillar/database";
import { logger } from "../common/logger.js";
import type { DocumentSearchResult } from "@pillar/shared";

const VECTOR_DIMENSION = 128;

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
 * Generates a normalized 128-dimensional dense semantic embedding vector for a text string.
 */
export function generateEmbedding(text: string): number[] {
  const vec = new Array<number>(VECTOR_DIMENSION).fill(0);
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

  // Feature projection: Unigrams & Bigrams mapped into vector dimensions
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;

    // Unigram hashing
    let hash = 0;
    for (let c = 0; c < word.length; c++) {
      hash = (hash << 5) - hash + word.charCodeAt(c);
      hash |= 0;
    }
    const idx = Math.abs(hash) % VECTOR_DIMENSION;
    vec[idx] = (vec[idx] ?? 0) + 1.0;

    // Bigram hashing
    if (i < words.length - 1) {
      const nextWord = words[i + 1];
      if (nextWord) {
        const bigram = `${word}_${nextWord}`;
        let bHash = 0;
        for (let c = 0; c < bigram.length; c++) {
          bHash = (bHash << 5) - bHash + bigram.charCodeAt(c);
          bHash |= 0;
        }
        const bIdx = Math.abs(bHash) % VECTOR_DIMENSION;
        vec[bIdx] = (vec[bIdx] ?? 0) + 0.5;
      }
    }
  }

  // L2 Vector Normalization
  let sumSq = 0;
  for (let i = 0; i < VECTOR_DIMENSION; i++) {
    const val = vec[i] ?? 0;
    sumSq += val * val;
  }

  if (sumSq > 0) {
    const norm = Math.sqrt(sumSq);
    for (let i = 0; i < VECTOR_DIMENSION; i++) {
      vec[i] = Number(((vec[i] ?? 0) / norm).toFixed(6));
    }
  }

  return vec;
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

export interface IngestDocumentParams {
  tenantId: string;
  projectId?: string;
  documentId: string;
  documentName: string;
  documentType?: string;
  content: string;
}

/**
 * Ingests document content by chunking, embedding, and persisting vectors in Prisma database.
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

  // Clear existing embeddings for this document to allow re-indexing
  await prisma.documentEmbedding.deleteMany({
    where: { tenantId, documentId },
  });

  const chunks = chunkDocumentText(content);
  if (chunks.length === 0) {
    return { chunksIngested: 0 };
  }

  const records = chunks.map((chunk, index) => {
    const vector = generateEmbedding(chunk);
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
}

export interface SearchDocumentsParams {
  tenantId: string;
  projectId?: string;
  query: string;
  documentType?: string;
  limit?: number;
  minScore?: number;
}

/**
 * Queries tenant document chunk embeddings using vector cosine similarity.
 */
export async function searchDocumentVectors(
  params: SearchDocumentsParams,
): Promise<DocumentSearchResult[]> {
  const {
    tenantId,
    projectId,
    query,
    documentType,
    limit = 5,
    minScore = 0.05,
  } = params;

  const queryVector = generateEmbedding(query);

  const where: Record<string, unknown> = { tenantId };
  if (projectId) where.projectId = projectId;
  if (documentType && documentType !== "all") {
    where.documentType = documentType;
  }

  const candidates = await prisma.documentEmbedding.findMany({
    where,
    select: {
      documentId: true,
      documentName: true,
      documentType: true,
      chunkIndex: true,
      content: true,
      vector: true,
    },
  });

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
