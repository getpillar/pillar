import { pillarAIQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { pillarAIConfig } from "@pillar/config";
import type { EmbedDocumentJobData } from "@pillar/shared";

export interface TriggerDocumentEmbeddingParams {
  tenantId: string;
  projectId?: string | null;
  documentId: string;
  documentName: string;
  documentType?: string;
  storagePath?: string | null;
  mimeType?: string | null;
  tags?: string[];
  versionNumber?: number;
  userId?: string | null;
  enabled?: boolean;
}

/**
 * Normalizes document type and contextual hints into standard RAG document categories:
 * 'contract' | 'spec' | 'submittal' | 'blueprint' | 'general'
 */
export function mapDocumentCategory(
  type: string,
  name = "",
  tags: string[] = [],
): "contract" | "spec" | "submittal" | "blueprint" | "general" {
  const lowerType = type.toLowerCase().trim();
  const lowerName = name.toLowerCase().trim();
  const tagList = tags.map((t) => t.toLowerCase().trim());

  if (
    lowerType === "contract" ||
    lowerName.includes("contract") ||
    lowerName.includes("agreement") ||
    tagList.some((t) => t.includes("contract") || t.includes("agreement"))
  ) {
    return "contract";
  }

  if (
    lowerType === "blueprint" ||
    lowerType === "drawing" ||
    lowerName.includes("blueprint") ||
    lowerName.includes("drawing") ||
    lowerName.includes("plan") ||
    tagList.some(
      (t) =>
        t.includes("blueprint") || t.includes("drawing") || t.includes("plan"),
    )
  ) {
    return "blueprint";
  }

  if (
    lowerType === "spec" ||
    lowerType === "specification" ||
    lowerName.includes("spec") ||
    lowerName.includes("specification") ||
    tagList.some((t) => t.includes("spec"))
  ) {
    return "spec";
  }

  if (
    lowerType === "submittal" ||
    lowerName.includes("submittal") ||
    tagList.some((t) => t.includes("submittal"))
  ) {
    return "submittal";
  }

  return "general";
}

/**
 * Dispatches a non-blocking background job to embed the uploaded document for RAG vector retrieval.
 * Guaranteed not to block synchronous HTTP upload response.
 */
export async function triggerDocumentEmbedding(
  params: TriggerDocumentEmbeddingParams,
): Promise<{ enqueued: boolean; reason?: string }> {
  const {
    tenantId,
    projectId,
    documentId,
    documentName,
    documentType = "general",
    storagePath,
    mimeType,
    tags = [],
    versionNumber = 1,
    userId,
  } = params;

  const isEnabled = params.enabled ?? pillarAIConfig.enabled;

  if (!isEnabled) {
    logger.debug(
      { tenantId, documentId },
      "[PillarAI Embedding] Skipping automatic document embedding: PillarAI is disabled in configuration",
    );
    return { enqueued: false, reason: "PILLAR_AI_DISABLED" };
  }

  if (!tenantId || !documentId || !documentName) {
    logger.warn(
      { tenantId, documentId, documentName },
      "[PillarAI Embedding] Missing required attributes to enqueue document embedding",
    );
    return { enqueued: false, reason: "MISSING_REQUIRED_FIELDS" };
  }

  const category = mapDocumentCategory(documentType, documentName, tags);

  const jobPayload: EmbedDocumentJobData = {
    tenantId,
    projectId: projectId || undefined,
    documentId,
    documentName,
    documentType: category,
    storagePath: storagePath || null,
    mimeType: mimeType || null,
    tags,
    versionNumber,
    userId: userId || null,
  };

  try {
    await pillarAIQueue.add("embed-document", jobPayload, {
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: true,
      removeOnFail: { count: 100 },
    });

    logger.info(
      { tenantId, projectId, documentId, category, versionNumber },
      "[PillarAI Embedding] Enqueued document for automated vector embedding",
    );

    return { enqueued: true };
  } catch (err) {
    // Non-fatal: Log failure without breaking document upload
    logger.error(
      { err, tenantId, documentId },
      "[PillarAI Embedding] Failed to enqueue document embedding background job",
    );
    return { enqueued: false, reason: "QUEUE_ERROR" };
  }
}
