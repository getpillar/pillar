-- Migration: 20261124000000_enable_pgvector_rag
-- Description: Enables PostgreSQL pgvector extension, creates native vector(768) column, HNSW cosine index, composite tenant index, and auto-sync trigger.

-- 1. Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Add native vector(768) column to document_embeddings
ALTER TABLE "document_embeddings" ADD COLUMN IF NOT EXISTS "embedding" vector(768);

-- 3. Backfill existing vectors from float[] array if any exist
UPDATE "document_embeddings"
SET "embedding" = ("vector"::text)::vector
WHERE "embedding" IS NULL AND "vector" IS NOT NULL AND cardinality("vector") = 768;

-- 4. Create HNSW index for sub-50ms cosine similarity searches
CREATE INDEX IF NOT EXISTS "document_embeddings_embedding_hnsw_idx"
ON "document_embeddings"
USING hnsw ("embedding" vector_cosine_ops);

-- 5. Create composite index on (tenantId, projectId) for tenant-scoped vector queries
CREATE INDEX IF NOT EXISTS "document_embeddings_tenantId_projectId_idx"
ON "document_embeddings"("tenantId", "projectId");

-- 6. Create trigger function to keep native "embedding" vector column in sync with "vector" Float[] column
CREATE OR REPLACE FUNCTION sync_document_embedding_vector()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."vector" IS NOT NULL AND cardinality(NEW."vector") = 768 THEN
    NEW."embedding" := (NEW."vector"::text)::vector;
  ELSE
    NEW."embedding" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 7. Drop trigger if exists and recreate
DROP TRIGGER IF EXISTS trg_sync_document_embedding_vector ON "document_embeddings";
CREATE TRIGGER trg_sync_document_embedding_vector
BEFORE INSERT OR UPDATE ON "document_embeddings"
FOR EACH ROW
EXECUTE FUNCTION sync_document_embedding_vector();
