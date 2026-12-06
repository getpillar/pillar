import { describe, it, expect, beforeEach, vi } from "vitest";
import { pdfService } from "@/common/services/pdf.service.js";
import { storageService } from "@/common/services/storage.service.js";
import { reportsQueue } from "@/common/queues.js";
import type { TDocumentDefinitions } from "pdfmake/interfaces.js";

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-pdf-1" }),
  },
}));

vi.mock("@pillar/database", () => {
  const mockPrisma = {
    project: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ id: "proj-101", name: "Grand Tower Center" }),
    },
    weatherDelay: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: "wd-1",
          delayDate: new Date(),
          delayHours: 4,
          reason: "Heavy Rain",
        },
      ]),
    },
    task: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: "t-1", title: "Foundation Pour", status: "in_progress" },
        ]),
    },
    safetyIncident: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    changeOrder: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: "co-1", coNumber: "CO-001", title: "Add Rebar Support" },
        ]),
    },
    expense: {
      findMany: vi.fn().mockResolvedValue([{ id: "exp-1", amount: 15400.5 }]),
    },
    dailyReport: {
      findFirst: vi.fn().mockResolvedValue({
        id: "dr-101",
        reportDate: new Date("2026-06-15T00:00:00.000Z"),
        weather: "Sunny",
        temperature: 75,
        workersCount: 42,
        workSummary: "Installed drywall on 4th floor.",
        safetyNotes: "All workers wearing PPE.",
        project: { id: "proj-101", name: "Grand Tower Center" },
      }),
    },
    lienWaiver: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ownerWeeklyReport: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  return {
    prisma: mockPrisma,
    tenantContext: {
      run: vi.fn((_ctx, fn) => fn()),
    },
  };
});

describe("PdfService Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("generatePdfBuffer", () => {
    it("should generate a valid PDF Buffer with %PDF header", async () => {
      const docDefinition: TDocumentDefinitions = {
        content: [
          { text: "Pillar Construction Platform", fontSize: 16, bold: true },
          { text: "Automated Test PDF Document" },
        ],
        defaultStyle: {
          font: "Helvetica",
        },
      };

      const buffer = await pdfService.generatePdfBuffer(docDefinition);
      expect(buffer).toBeInstanceOf(Buffer);
      expect(buffer.length).toBeGreaterThan(100);

      // Standard PDF magic bytes start with %PDF
      const header = buffer.subarray(0, 4).toString("utf8");
      expect(header).toBe("%PDF");
    });
  });

  describe("persistPdf", () => {
    it("should write buffer to storageService and return valid signed download URL", async () => {
      const sampleBuffer = Buffer.from("%PDF-1.4 Mock Content");
      const url = await pdfService.persistPdf(sampleBuffer, "test-export.pdf");

      expect(url).toBeDefined();
      expect(url).toContain("test-export.pdf");

      const exists = await storageService.fileExists("reports/test-export.pdf");
      expect(exists).toBe(true);
    });

    it("should store tenant-scoped PDFs in dedicated tenant directories", async () => {
      const sampleBuffer = Buffer.from("%PDF-1.4 Tenant Content");
      const url = await pdfService.persistPdf(
        sampleBuffer,
        "quarterly-audit.pdf",
        {
          tenantId: "tenant-alpha",
          projectId: "proj-beta",
          category: "audits",
        },
      );

      expect(url).toBeDefined();
      expect(url).toContain("quarterly-audit.pdf");

      const exists = await storageService.fileExists(
        "tenant-alpha/proj-beta/audits/quarterly-audit.pdf",
      );
      expect(exists).toBe(true);
    });
  });

  describe("generateLienWaiverPdf", () => {
    it("should generate lien waiver document and return URL", async () => {
      const url = await pdfService.generateLienWaiverPdf({
        tenantId: "tenant-1",
        projectId: "proj-101",
        waiverId: "waiver-999",
        type: "Conditional Final",
        amount: 250000,
      });

      expect(url).toContain("lien-waiver-waiver-999.pdf");
    });
  });

  describe("generateOwnerWeeklyReportPdf", () => {
    it("should aggregate project progress and return owner report URL", async () => {
      const url = await pdfService.generateOwnerWeeklyReportPdf({
        tenantId: "tenant-1",
        projectId: "proj-101",
        reportId: "rep-555",
        startDate: new Date("2026-06-01"),
        endDate: new Date("2026-06-07"),
      });

      expect(url).toContain("owner-report-rep-555.pdf");
    });
  });

  describe("generateDailyReportPdf", () => {
    it("should fetch daily report and return report URL", async () => {
      const url = await pdfService.generateDailyReportPdf("dr-101", "tenant-1");
      expect(url).toContain("daily-report-dr-101.pdf");
    });
  });

  describe("queuePdfGeneration", () => {
    it("should enqueue generate-pdf job to reportsQueue", async () => {
      await pdfService.queuePdfGeneration({
        documentType: "lien-waiver",
        tenantId: "tenant-1",
        projectId: "proj-101",
        recordId: "waiver-999",
      });

      expect(reportsQueue.add).toHaveBeenCalledWith(
        "generate-pdf",
        expect.objectContaining({
          documentType: "lien-waiver",
          tenantId: "tenant-1",
          recordId: "waiver-999",
        }),
        expect.any(Object),
      );
    });
  });

  describe("processPdfJob", () => {
    it("should process lien-waiver job, persist permanent storageKey (not expiring URL) in DB, and return readable documentUrl", async () => {
      const { prisma } = await import("@pillar/database");
      const result = await pdfService.processPdfJob({
        documentType: "lien-waiver",
        tenantId: "tenant-1",
        recordId: "waiver-999",
        data: {
          projectId: "proj-101",
          type: "Unconditional",
          amount: 50000,
        },
      });

      expect(result.success).toBe(true);
      expect(result.storageKey).toBe(
        "tenant-1/proj-101/lien-waivers/lien-waiver-waiver-999.pdf",
      );
      expect(result.documentUrl).toContain("lien-waiver-waiver-999.pdf");
      expect(result.filename).toBe("lien-waiver-waiver-999.pdf");
      expect(prisma.lienWaiver.updateMany).toHaveBeenCalledWith({
        where: { id: "waiver-999", tenantId: "tenant-1" },
        data: {
          documentUrl:
            "tenant-1/proj-101/lien-waivers/lien-waiver-waiver-999.pdf",
          status: "PENDING_SIGNATURE",
        },
      });
    });

    it("should persist permanent storageKey for owner-weekly-report jobs without expiring query params", async () => {
      const { prisma } = await import("@pillar/database");
      const result = await pdfService.processPdfJob({
        documentType: "owner-weekly-report",
        tenantId: "tenant-1",
        projectId: "proj-101",
        recordId: "rep-777",
        data: {
          startDate: "2026-06-01T00:00:00.000Z",
          endDate: "2026-06-07T00:00:00.000Z",
        },
      });

      expect(result.success).toBe(true);
      expect(result.storageKey).toBe(
        "tenant-1/proj-101/owner-reports/owner-report-rep-777.pdf",
      );
      expect(prisma.ownerWeeklyReport.updateMany).toHaveBeenCalledWith({
        where: { id: "rep-777", tenantId: "tenant-1" },
        data: {
          documentUrl:
            "tenant-1/proj-101/owner-reports/owner-report-rep-777.pdf",
          status: "COMPLETED",
        },
      });
    });

    it("should process custom docDefinition job", async () => {
      const result = await pdfService.processPdfJob({
        documentType: "custom",
        tenantId: "tenant-1",
        docDefinition: {
          content: [{ text: "Custom Report" }],
          defaultStyle: { font: "Helvetica" },
        },
      });

      expect(result.success).toBe(true);
      expect(result.documentUrl).toBeDefined();
    });
  });
});
