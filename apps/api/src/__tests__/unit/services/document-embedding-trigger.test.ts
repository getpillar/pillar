import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  triggerDocumentEmbedding,
  mapDocumentCategory,
} from "@/modules/pillar-ai/services/document-embedding-trigger.service.js";
import { pillarAIQueue } from "@/common/queues.js";

describe("Document Embedding Trigger Service Unit Tests (Phase 2 Task 2.4)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("mapDocumentCategory", () => {
    it("should map explicit categories directly", () => {
      expect(mapDocumentCategory("contract")).toBe("contract");
      expect(mapDocumentCategory("spec")).toBe("spec");
      expect(mapDocumentCategory("submittal")).toBe("submittal");
      expect(mapDocumentCategory("blueprint")).toBe("blueprint");
    });

    it("should infer category from document name when generic type is provided", () => {
      expect(
        mapDocumentCategory("file", "AIA_Standard_Subcontract_Agreement.pdf"),
      ).toBe("contract");
      expect(
        mapDocumentCategory("file", "Section 03300 Concrete Spec.pdf"),
      ).toBe("spec");
      expect(
        mapDocumentCategory("other", "Submittal Package HVAC Fan Coils.xlsx"),
      ).toBe("submittal");
      expect(
        mapDocumentCategory("file", "Foundation Plan Drawing A-101.dwg"),
      ).toBe("blueprint");
    });

    it("should infer category from tags", () => {
      expect(
        mapDocumentCategory("file", "Doc123.pdf", ["legal", "contract"]),
      ).toBe("contract");
      expect(mapDocumentCategory("file", "Doc456.pdf", ["civil", "spec"])).toBe(
        "spec",
      );
      expect(mapDocumentCategory("file", "Doc789.pdf", ["submittal-log"])).toBe(
        "submittal",
      );
      expect(mapDocumentCategory("file", "Doc101.pdf", ["drawing"])).toBe(
        "blueprint",
      );
    });

    it("should fallback to 'general' when no specific pattern matches", () => {
      expect(
        mapDocumentCategory("file", "Weekly Safety Meeting Minutes.pdf"),
      ).toBe("general");
      expect(mapDocumentCategory("invoice", "Invoice_9901.pdf")).toBe(
        "general",
      );
    });
  });

  describe("triggerDocumentEmbedding", () => {
    it("should skip enqueueing when enabled is false", async () => {
      const queueAddSpy = vi.spyOn(pillarAIQueue, "add");

      const result = await triggerDocumentEmbedding({
        tenantId: "tenant-1",
        projectId: "proj-1",
        documentId: "doc-1",
        documentName: "Concrete Spec.pdf",
        enabled: false,
      });

      expect(result.enqueued).toBe(false);
      expect(result.reason).toBe("PILLAR_AI_DISABLED");
      expect(queueAddSpy).not.toHaveBeenCalled();
    });

    it("should fail validation if required fields are missing", async () => {
      const result1 = await triggerDocumentEmbedding({
        tenantId: "",
        documentId: "doc-1",
        documentName: "Spec.pdf",
        enabled: true,
      });
      expect(result1.enqueued).toBe(false);
      expect(result1.reason).toBe("MISSING_REQUIRED_FIELDS");

      const result2 = await triggerDocumentEmbedding({
        tenantId: "tenant-1",
        documentId: "",
        documentName: "Spec.pdf",
        enabled: true,
      });
      expect(result2.enqueued).toBe(false);
      expect(result2.reason).toBe("MISSING_REQUIRED_FIELDS");
    });

    it("should successfully enqueue an embed-document job to pillarAIQueue", async () => {
      const queueAddSpy = vi
        // TYPE-CAST-REASON: Vitest spy on BullMQ Queue.add
        .spyOn(pillarAIQueue, "add")
        .mockResolvedValue({ id: "job-123" } as unknown as never);

      const result = await triggerDocumentEmbedding({
        tenantId: "tenant-100",
        projectId: "proj-200",
        documentId: "doc-300",
        documentName: "Structural Steel Spec 05120.pdf",
        documentType: "spec",
        storagePath: "tenant-100/proj-200/doc-300/v1_spec.pdf",
        mimeType: "application/pdf",
        tags: ["structural", "spec"],
        versionNumber: 2,
        userId: "user-400",
        enabled: true,
      });

      expect(result.enqueued).toBe(true);
      expect(queueAddSpy).toHaveBeenCalledWith(
        "embed-document",
        expect.objectContaining({
          tenantId: "tenant-100",
          projectId: "proj-200",
          documentId: "doc-300",
          documentName: "Structural Steel Spec 05120.pdf",
          documentType: "spec",
          storagePath: "tenant-100/proj-200/doc-300/v1_spec.pdf",
          mimeType: "application/pdf",
          tags: ["structural", "spec"],
          versionNumber: 2,
          userId: "user-400",
        }),
        expect.objectContaining({
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: true,
        }),
      );
    });

    it("should handle BullMQ enqueue failures gracefully without throwing", async () => {
      vi.spyOn(pillarAIQueue, "add").mockRejectedValue(
        new Error("Redis connection error"),
      );

      const result = await triggerDocumentEmbedding({
        tenantId: "tenant-100",
        projectId: "proj-200",
        documentId: "doc-300",
        documentName: "Spec.pdf",
        enabled: true,
      });

      expect(result.enqueued).toBe(false);
      expect(result.reason).toBe("QUEUE_ERROR");
    });
  });
});
