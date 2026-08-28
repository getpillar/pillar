import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import { pdfService } from "@/common/services/pdf.service.js";

/**
 * Helper to generate a PDF buffer from pdfmake doc definition
 */
export const generatePdfBuffer = async (
  docDefinition: TDocumentDefinitions,
): Promise<Buffer> => {
  return pdfService.generatePdfBuffer(docDefinition);
};

/**
 * Uploads or persists the PDF and returns a URL
 */
export const uploadPdfToS3Mock = async (
  buffer: Buffer,
  filename: string,
): Promise<string> => {
  return pdfService.persistPdf(buffer, filename);
};

/**
 * Builds a Lien Waiver PDF
 */
export const generateLienWaiverPdf = async (data: {
  tenantId: string;
  projectId: string;
  waiverId: string;
  type: string;
  amount: number | string;
}): Promise<string> => {
  return pdfService.generateLienWaiverPdf(data);
};

/**
 * Builds an Owner Weekly Report PDF
 */
export const generateOwnerWeeklyReportPdf = async (data: {
  tenantId: string;
  projectId: string;
  reportId: string;
  startDate: Date;
  endDate: Date;
}): Promise<string> => {
  return pdfService.generateOwnerWeeklyReportPdf(data);
};

export { pdfService };
