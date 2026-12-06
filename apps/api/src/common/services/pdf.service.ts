// @ts-expect-error - DefinitelyTyped does not provide types for this deep internal import
import PdfPrinterImport from "pdfmake/src/Printer.js";
import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import path from "node:path";
import type { Readable } from "node:stream";
import { prisma } from "@pillar/database";
import { reportsQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { storageService } from "@/common/services/storage.service.js";

const ActualPdfPrinter =
  (PdfPrinterImport as { default?: unknown }).default || PdfPrinterImport;

// Standard Helvetica fonts available out-of-the-box in PDF engines
const fonts = {
  Helvetica: {
    normal: "Helvetica",
    bold: "Helvetica-Bold",
    italics: "Helvetica-Oblique",
    bolditalics: "Helvetica-BoldOblique",
  },
  Roboto: {
    normal: "Helvetica",
    bold: "Helvetica-Bold",
    italics: "Helvetica-Oblique",
    bolditalics: "Helvetica-BoldOblique",
  },
};

interface IPdfDocument extends Readable {
  end(): void;
}

interface PdfPrinterInstance {
  createPdfKitDocument(
    docDefinition: TDocumentDefinitions,
  ): Promise<IPdfDocument>;
}

export type PdfDocumentType =
  | "lien-waiver"
  | "owner-weekly-report"
  | "daily-report"
  | "payment-application"
  | "weather-delay"
  | "custom";

export interface GeneratePdfJobData {
  documentType: PdfDocumentType;
  tenantId: string;
  projectId?: string;
  recordId?: string;
  userId?: string;
  data?: Record<string, unknown>;
  docDefinition?: TDocumentDefinitions;
}

export interface PdfJobResult {
  success: boolean;
  storageKey?: string;
  documentUrl: string;
  filename: string;
}

export class PdfService {
  private printer: PdfPrinterInstance | null = null;

  private getPrinter(): PdfPrinterInstance {
    if (!this.printer) {
      const PrinterConstructor = ActualPdfPrinter as unknown as new (
        fonts: unknown,
        fs: unknown,
        urlResolver: unknown,
      ) => PdfPrinterInstance;
      const dummyUrlResolver = {
        resolve: () => {},
        resolved: async () => {},
      };
      this.printer = new PrinterConstructor(fonts, undefined, dummyUrlResolver);
    }
    return this.printer;
  }

  /**
   * Generates a raw PDF buffer from any valid pdfmake document definition.
   */
  public async generatePdfBuffer(
    docDefinition: TDocumentDefinitions,
  ): Promise<Buffer> {
    const printer = this.getPrinter();
    const pdfDoc = await printer.createPdfKitDocument(docDefinition);
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      pdfDoc.on("data", (chunk: Buffer) => chunks.push(chunk));
      pdfDoc.on("end", () => resolve(Buffer.concat(chunks)));
      pdfDoc.on("error", (err: Error) => reject(err));
      pdfDoc.end();
    });
  }

  /**
   * Saves or uploads the generated PDF buffer and returns its permanent immutable
   * storage key (never a short-lived expiring presigned URL). Callers serving
   * client responses resolve fresh signed URLs via `storageService.resolveDocumentUrl`.
   */
  public async persistPdf(
    buffer: Buffer,
    filename: string,
    options?: {
      tenantId?: string;
      projectId?: string;
      category?: string;
    },
  ): Promise<string> {
    const safeFilename = path
      .basename(filename)
      .replace(/[^a-zA-Z0-9_.-]/g, "_");

    let relativeKey: string;
    if (options?.tenantId) {
      const tenant = path.basename(options.tenantId);
      const project = options.projectId
        ? path.basename(options.projectId)
        : "general";
      const category = options.category
        ? path.basename(options.category)
        : "reports";
      relativeKey = path.posix.join(tenant, project, category, safeFilename);
    } else {
      relativeKey = path.posix.join("reports", safeFilename);
    }

    const saved = await storageService.saveBuffer(
      relativeKey,
      buffer,
      "application/pdf",
    );
    return saved.storagePath;
  }

  /**
   * Generates a Lien Waiver PDF.
   */
  public async generateLienWaiverPdf(data: {
    tenantId: string;
    projectId: string;
    waiverId: string;
    type: string;
    amount: number | string;
  }): Promise<string> {
    const docDefinition: TDocumentDefinitions = {
      content: [
        {
          text: `${data.type.toUpperCase()} LIEN WAIVER AND RELEASE`,
          style: "header",
        },
        { text: "\n\n" },
        { text: `Project ID: ${data.projectId}` },
        { text: `Waiver ID: ${data.waiverId}` },
        { text: "\n" },
        {
          text: `Upon receipt by the undersigned of a check in the sum of $${Number(
            data.amount,
          ).toFixed(
            2,
          )} payable to the undersigned, and when the check has been properly endorsed and has been paid by the bank... this document shall become effective to release any mechanic's lien, stop notice, or bond right the undersigned has on the job.`,
        },
        { text: "\n\n\n\n\n" },
        { text: "____________________________________" },
        { text: "Authorized Signature", margin: [0, 5, 0, 0] },
      ],
      styles: {
        header: {
          fontSize: 18,
          bold: true,
          alignment: "center",
        },
      },
      defaultStyle: {
        font: "Helvetica",
      },
    };

    const buffer = await this.generatePdfBuffer(docDefinition);
    return this.persistPdf(buffer, `lien-waiver-${data.waiverId}.pdf`, {
      tenantId: data.tenantId,
      projectId: data.projectId,
      category: "lien-waivers",
    });
  }

  /**
   * Generates an Owner Weekly Executive Report PDF.
   */
  public async generateOwnerWeeklyReportPdf(data: {
    tenantId: string;
    projectId: string;
    reportId: string;
    startDate: Date;
    endDate: Date;
  }): Promise<string> {
    const { tenantId, projectId, reportId, startDate, endDate } = data;

    const [project, weatherDelays, tasks, incidents, changeOrders, expenses] =
      await Promise.all([
        prisma.project.findFirst({
          where: { id: projectId, tenantId, deletedAt: null },
        }),
        prisma.weatherDelay.findMany({
          where: {
            tenantId,
            projectId,
            delayDate: { gte: startDate, lte: endDate },
          },
        }),
        prisma.task.findMany({
          where: {
            tenantId,
            projectId,
            OR: [
              { status: "in_progress" },
              {
                status: "completed",
                updatedAt: { gte: startDate, lte: endDate },
              },
            ],
          },
        }),
        prisma.safetyIncident.findMany({
          where: {
            tenantId,
            projectId,
            createdAt: { gte: startDate, lte: endDate },
          },
        }),
        prisma.changeOrder.findMany({
          where: {
            tenantId,
            projectId,
            deletedAt: null,
            createdAt: { gte: startDate, lte: endDate },
          },
        }),
        prisma.expense.findMany({
          where: {
            tenantId,
            projectId,
            deletedAt: null,
            createdAt: { gte: startDate, lte: endDate },
          },
        }),
      ]);

    const totalExpenseAmount = expenses.reduce(
      (sum, e) => sum + Number(e.amount),
      0,
    );

    const docDefinition: TDocumentDefinitions = {
      content: [
        { text: "PILLAR CONSTRUCTION PLATFORM", style: "brandHeader" },
        { text: "EXECUTIVE OWNER WEEKLY REPORT", style: "reportTitle" },
        {
          text: `Project: ${project?.name || "Global Portfolio"} | Period: ${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()}`,
          style: "subHeader",
        },
        { text: "\n" },
        {
          table: {
            widths: ["*", "*", "*", "*"],
            body: [
              [
                { text: "Active Tasks", bold: true },
                { text: "Weather Delays", bold: true },
                { text: "Safety Incidents", bold: true },
                { text: "Period Cost", bold: true },
              ],
              [
                tasks.length.toString(),
                weatherDelays.length.toString(),
                incidents.length.toString(),
                `$${totalExpenseAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
              ],
            ],
          },
          margin: [0, 0, 0, 15],
        },
        { text: "Change Orders Processed", style: "sectionHeader" },
        {
          text: `${changeOrders.length} change order(s) logged in this reporting window.`,
          margin: [0, 0, 0, 15],
        },
      ],
      styles: {
        brandHeader: { fontSize: 10, bold: true, color: "#A68B5B" },
        reportTitle: { fontSize: 18, bold: true, margin: [0, 5, 0, 5] },
        subHeader: { fontSize: 11, color: "#666666" },
        sectionHeader: { fontSize: 13, bold: true, margin: [0, 10, 0, 5] },
      },
      defaultStyle: { font: "Helvetica" },
    };

    const buffer = await this.generatePdfBuffer(docDefinition);
    return this.persistPdf(buffer, `owner-report-${reportId}.pdf`, {
      tenantId,
      projectId,
      category: "owner-reports",
    });
  }

  /**
   * Generates a Daily Report PDF from an existing reportId.
   */
  public async generateDailyReportPdf(
    reportId: string,
    tenantId: string,
  ): Promise<string> {
    const report = await prisma.dailyReport.findFirst({
      where: { id: reportId, tenantId, deletedAt: null },
      include: { project: { select: { id: true, name: true } } },
    });

    if (!report) {
      throw new Error(`Daily report ${reportId} not found`);
    }

    const docDefinition: TDocumentDefinitions = {
      content: [
        { text: "PILLAR DAILY CONSTRUCTION REPORT", style: "header" },
        {
          text: `Project: ${report.project.name} | Date: ${report.reportDate.toISOString().split("T")[0]}`,
          style: "subheader",
          margin: [0, 5, 0, 15],
        },
        {
          table: {
            widths: ["*", "*"],
            body: [
              [
                { text: "Weather Conditions", bold: true },
                report.weather || "Clear",
              ],
              [
                { text: "Temperature", bold: true },
                report.temperature ? `${report.temperature}°F` : "N/A",
              ],
              [
                { text: "Workers On Site", bold: true },
                report.workersCount?.toString() || "0",
              ],
              [
                { text: "Work Performed", bold: true },
                report.workSummary || "None reported",
              ],
              [
                { text: "Safety Notes", bold: true },
                report.safetyNotes || "Zero incidents",
              ],
            ],
          },
        },
      ],
      styles: {
        header: { fontSize: 18, bold: true },
        subheader: { fontSize: 12, color: "#555555" },
      },
      defaultStyle: { font: "Helvetica" },
    };

    const buffer = await this.generatePdfBuffer(docDefinition);
    return this.persistPdf(buffer, `daily-report-${reportId}.pdf`, {
      tenantId,
      projectId: report.project.id,
      category: "daily-reports",
    });
  }

  /**
   * Enqueues a background PDF generation job to BullMQ.
   */
  public async queuePdfGeneration(data: GeneratePdfJobData) {
    return reportsQueue.add("generate-pdf", data, {
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: true,
      removeOnFail: { count: 100 },
    });
  }

  /**
   * Handles execution of a BullMQ PDF generation job.
   */
  public async processPdfJob(data: GeneratePdfJobData): Promise<PdfJobResult> {
    let storageKey = "";
    let filename = `document-${Date.now()}.pdf`;

    switch (data.documentType) {
      case "lien-waiver": {
        const waiverId = data.recordId || (data.data?.waiverId as string);
        const projectId = data.projectId || (data.data?.projectId as string);
        const type = (data.data?.type as string) || "Conditional";
        const amount = (data.data?.amount as number | string) || 0;

        filename = `lien-waiver-${waiverId}.pdf`;
        storageKey = await this.generateLienWaiverPdf({
          tenantId: data.tenantId,
          projectId,
          waiverId,
          type,
          amount,
        });

        if (waiverId) {
          await prisma.lienWaiver.updateMany({
            where: { id: waiverId, tenantId: data.tenantId },
            data: { documentUrl: storageKey, status: "PENDING_SIGNATURE" },
          });
        }
        break;
      }
      case "owner-weekly-report": {
        const reportId = data.recordId || (data.data?.reportId as string);
        const projectId = data.projectId || (data.data?.projectId as string);
        const startDate = data.data?.startDate
          ? new Date(data.data.startDate as string)
          : new Date();
        const endDate = data.data?.endDate
          ? new Date(data.data.endDate as string)
          : new Date();

        filename = `owner-report-${reportId}.pdf`;
        storageKey = await this.generateOwnerWeeklyReportPdf({
          tenantId: data.tenantId,
          projectId,
          reportId,
          startDate,
          endDate,
        });

        if (reportId) {
          await prisma.ownerWeeklyReport.updateMany({
            where: { id: reportId, tenantId: data.tenantId },
            data: { documentUrl: storageKey, status: "COMPLETED" },
          });
        }
        break;
      }
      case "daily-report": {
        const reportId = data.recordId || (data.data?.reportId as string);
        filename = `daily-report-${reportId}.pdf`;
        storageKey = await this.generateDailyReportPdf(reportId, data.tenantId);
        break;
      }
      case "custom":
      default: {
        if (data.docDefinition) {
          const buffer = await this.generatePdfBuffer(data.docDefinition);
          storageKey = await this.persistPdf(buffer, filename, {
            tenantId: data.tenantId,
            projectId: data.projectId,
            category: "custom",
          });
        } else {
          throw new Error(
            `Missing document definition for custom PDF generation`,
          );
        }
        break;
      }
    }

    const documentUrl = await storageService.resolveDocumentUrl(storageKey);

    logger.info(
      `[PdfService] Generated ${data.documentType} PDF at storageKey=${storageKey}`,
    );
    return {
      success: true,
      storageKey,
      documentUrl,
      filename,
    };
  }
}

export const pdfService = new PdfService();
