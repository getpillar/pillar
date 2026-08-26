// @ts-expect-error - DefinitelyTyped does not provide types for this deep internal import
import PdfPrinterImport from "pdfmake/src/Printer.js";
import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import fs from "fs";
import path from "path";
import os from "os";
import type { Readable } from "stream";
import { prisma } from "@pillar/database";

const ActualPdfPrinter =
  (PdfPrinterImport as { default?: unknown }).default || PdfPrinterImport;

// Define fonts for pdfmake using standard Helvetica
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

let printerInstance: PdfPrinterInstance | null = null;

function getPrinter(): PdfPrinterInstance {
  if (!printerInstance) {
    const PrinterConstructor = ActualPdfPrinter as unknown as new (
      fonts: unknown,
      fs: unknown,
      urlResolver: unknown,
    ) => PdfPrinterInstance;
    const dummyUrlResolver = {
      resolve: () => {},
      resolved: async () => {},
    };
    printerInstance = new PrinterConstructor(
      fonts,
      undefined,
      dummyUrlResolver,
    );
  }
  return printerInstance;
}

/**
 * Helper to generate a PDF buffer from pdfmake doc definition
 */
export const generatePdfBuffer = async (
  docDefinition: TDocumentDefinitions,
): Promise<Buffer> => {
  const printer = getPrinter();
  const pdfDoc = await printer.createPdfKitDocument(docDefinition);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdfDoc.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdfDoc.on("end", () => resolve(Buffer.concat(chunks)));
    pdfDoc.on("error", (err: Error) => reject(err));
    pdfDoc.end();
  });
};

/**
 * Simulates uploading the PDF to an S3 bucket and returns a mock URL
 */
export const uploadPdfToS3Mock = async (
  buffer: Buffer,
  filename: string,
): Promise<string> => {
  // In a real implementation, this would use AWS SDK (S3 client)
  // For our Staff Engineering blueprint, we mock the S3 response to maintain statelessness
  // but we can write to the OS temp directory just so the file actually exists locally if needed for debugging
  const safeFilename = path.basename(filename);
  const tmpPath = path.join(os.tmpdir(), safeFilename);
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  fs.writeFileSync(tmpPath, buffer);

  // Return a realistic looking S3 URL
  return `https://pillar-saas-documents-prod.s3.us-east-1.amazonaws.com/waivers/${filename}`;
};

/**
 * Builds a Conditional Lien Waiver PDF
 */
export const generateLienWaiverPdf = async (data: {
  tenantId: string;
  projectId: string;
  waiverId: string;
  type: string;
  amount: number | string;
}): Promise<string> => {
  const docDefinition: TDocumentDefinitions = {
    content: [
      { text: `${data.type} LIEN WAIVER AND RELEASE`, style: "header" },
      { text: "\n\n" },
      {
        text: `Project ID: ${data.projectId}`,
      },
      {
        text: `Waiver ID: ${data.waiverId}`,
      },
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
      font: "Roboto",
    },
  };

  const buffer = await generatePdfBuffer(docDefinition);
  return uploadPdfToS3Mock(buffer, `lien-waiver-${data.waiverId}.pdf`);
};

/**
 * Builds a Weekly Owner Report PDF
 */
export const generateOwnerWeeklyReportPdf = async (data: {
  tenantId: string;
  projectId: string;
  reportId: string;
  startDate: Date;
  endDate: Date;
}): Promise<string> => {
  const { tenantId, projectId, reportId, startDate, endDate } = data;

  // Fetch real data from Prisma
  const [
    project,
    weatherDelays,
    tasks,
    incidents,
    changeOrders,
    expenses,
    photos,
  ] = await Promise.all([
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
          { status: "completed", updatedAt: { gte: startDate, lte: endDate } },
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
    prisma.photo.findMany({
      where: {
        tenantId,
        projectId,
        createdAt: { gte: startDate, lte: endDate },
      },
      take: 4,
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (!project) {
    throw new Error(`Project ${projectId} not found`);
  }

  // Fetch photo buffers safely (fallback if URL is broken)
  const fetchImageAsBase64 = async (url: string): Promise<string | null> => {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      return `data:${response.headers.get("content-type") || "image/jpeg"};base64,${buffer.toString("base64")}`;
    } catch {
      return null; // Silently fail image fetch for report stability
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const photoContents: any[] = [];
  if (photos.length > 0) {
    for (const photo of photos) {
      const base64 = await fetchImageAsBase64(photo.url);
      if (base64) {
        photoContents.push({
          image: base64,
          width: 250,
          margin: [0, 5, 0, 15],
        });
      }
      if (photo.caption) {
        photoContents.push({
          text: photo.caption,
          italics: true,
          fontSize: 10,
          margin: [0, 0, 0, 10],
        });
      }
    }
  }

  // Aggregate Financials
  const totalExpenses = expenses.reduce(
    (acc, exp) => acc + exp.amount.toNumber(),
    0,
  );

  // Build Document Definition
  const docDefinition: TDocumentDefinitions = {
    content: [
      { text: "WEEKLY OWNER REPORT", style: "header" },
      { text: "\n" },
      { text: `Project: ${project.name}`, style: "subheader" },
      {
        text: `Period: ${startDate.toISOString().split("T")[0]} to ${endDate.toISOString().split("T")[0]}`,
      },
      { text: "\n" },

      { text: "1. Weather Delays", style: "sectionHeader" },
      weatherDelays.length > 0
        ? {
            ul: weatherDelays.map(
              (wd) =>
                `${wd.delayDate.toISOString().split("T")[0]} - ${wd.weatherType} (${wd.hoursLost} hours lost)`,
            ),
          }
        : { text: "No significant weather delays reported this week." },
      { text: "\n" },

      { text: "2. Schedule Progress", style: "sectionHeader" },
      tasks.length > 0
        ? {
            ul: tasks.map((t) => `${t.title} [${t.status}]`),
          }
        : { text: "No tasks updated this week." },
      { text: "\n" },

      { text: "3. Safety Incidents", style: "sectionHeader" },
      incidents.length > 0
        ? {
            ul: incidents.map((inc) => `${inc.incidentNumber} - ${inc.title}`),
          }
        : { text: "No safety incidents reported this week." },
      { text: "\n" },

      { text: "4. Change Orders", style: "sectionHeader" },
      changeOrders.length > 0
        ? {
            ul: changeOrders.map((co) => `${co.coNumber} - ${co.title}`),
          }
        : { text: "No change orders submitted this week." },
      { text: "\n" },

      { text: "5. Financial Snapshot (Weekly)", style: "sectionHeader" },
      { text: `Total Expenses Logged This Week: $${totalExpenses.toFixed(2)}` },
      { text: "\n" },

      { text: "6. Progress Photos", style: "sectionHeader" },
      photoContents.length > 0
        ? photoContents
        : { text: "No photos uploaded this week." },
    ],
    styles: {
      header: {
        fontSize: 20,
        bold: true,
        alignment: "center",
      },
      subheader: {
        fontSize: 16,
        bold: true,
        margin: [0, 5, 0, 5],
      },
      sectionHeader: {
        fontSize: 14,
        bold: true,
        margin: [0, 10, 0, 5],
      },
    },
    defaultStyle: {
      font: "Roboto",
    },
  };

  const buffer = await generatePdfBuffer(docDefinition);
  return uploadPdfToS3Mock(buffer, `owner-report-${reportId}.pdf`);
};
