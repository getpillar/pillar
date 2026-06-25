// @ts-expect-error - DefinitelyTyped does not provide types for this deep internal import
import PdfPrinterImport from "pdfmake/src/Printer.js";
import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import fs from "fs";
import path from "path";
import os from "os";
import type { Readable } from "stream";

// Define fonts for pdfmake
const fonts = {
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

const ActualPdfPrinterImport =
  (PdfPrinterImport as { default?: unknown }).default || PdfPrinterImport;
const PdfPrinter = ActualPdfPrinterImport as unknown as new (
  fonts: unknown,
) => {
  createPdfKitDocument(docDefinition: TDocumentDefinitions): IPdfDocument;
};
const printer = new PdfPrinter(fonts);

/**
 * Helper to generate a PDF buffer from pdfmake doc definition
 */
export const generatePdfBuffer = (
  docDefinition: TDocumentDefinitions,
): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    try {
      const pdfDoc = printer.createPdfKitDocument(docDefinition);
      const chunks: Buffer[] = [];
      pdfDoc.on("data", (chunk: Buffer) => chunks.push(chunk));
      pdfDoc.on("end", () => resolve(Buffer.concat(chunks)));
      pdfDoc.on("error", (err: Error) => reject(err));
      pdfDoc.end();
    } catch (error) {
      reject(error);
    }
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
  const tmpPath = path.join(os.tmpdir(), filename);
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
        text: `Upon receipt by the undersigned of a check in the sum of $${Number(data.amount).toFixed(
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
  const docDefinition: TDocumentDefinitions = {
    content: [
      { text: "WEEKLY OWNER REPORT", style: "header" },
      { text: "\n\n" },
      {
        text: `Project ID: ${data.projectId}`,
      },
      {
        text: `Period: ${data.startDate.toISOString().split("T")[0]} to ${
          data.endDate.toISOString().split("T")[0]
        }`,
      },
      { text: "\n\n" },
      { text: "1. Weather Delays", style: "subheader" },
      { text: "No significant weather delays reported this week." },
      { text: "\n" },
      { text: "2. Financial Snapshot", style: "subheader" },
      { text: "Budget remains on track. Retainage held: $0.00" },
      { text: "\n" },
      { text: "3. Progress Photos", style: "subheader" },
      { text: "[Photos would be injected here in a production build]" },
    ],
    styles: {
      header: {
        fontSize: 20,
        bold: true,
        alignment: "center",
      },
      subheader: {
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
  return uploadPdfToS3Mock(buffer, `owner-report-${data.reportId}.pdf`);
};
