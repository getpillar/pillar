import fs from "node:fs";
import path from "node:path";
import { logger } from "../common/logger.js";

export interface ExtractDocumentContentParams {
  documentName: string;
  documentType: string;
  projectId?: string | null;
  storagePath?: string | null;
  mimeType?: string | null;
  tags?: string[];
  versionNumber?: number;
  changeNotes?: string | null;
}

/**
 * Known text-based file extensions that can be read directly as UTF-8.
 */
const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".json",
  ".csv",
  ".tsv",
  ".html",
  ".htm",
  ".xml",
  ".yml",
  ".yaml",
  ".log",
  ".rtf",
  ".ini",
  ".conf",
]);

/**
 * Resolves the absolute path of a stored document across common monorepo directories.
 */
export function resolveStoredFilePath(storagePath: string): string | null {
  if (!storagePath) return null;

  const candidateBaseDirs: string[] = [];

  if (process.env.UPLOADS_DIR) {
    candidateBaseDirs.push(process.env.UPLOADS_DIR);
  }

  // Common workspace and monorepo root variants
  candidateBaseDirs.push(
    path.resolve(process.cwd(), "uploads"),
    path.resolve(process.cwd(), "..", "api", "uploads"),
    path.resolve(process.cwd(), "apps", "api", "uploads"),
    path.resolve(process.cwd(), "..", "..", "apps", "api", "uploads"),
  );

  for (const baseDir of candidateBaseDirs) {
    const fullPath = path.resolve(baseDir, storagePath);
    // Path traversal check
    if (fullPath.startsWith(path.resolve(baseDir)) && fs.existsSync(fullPath)) {
      return fullPath;
    }
  }

  return null;
}

/**
 * Extracts readable plain-text snippets from PDF streams without external dependencies.
 */
function extractTextFromPdfBuffer(buffer: Buffer): string {
  const content = buffer.toString("binary");
  const textSnippets: string[] = [];

  // Match simple PDF string literals inside text blocks: (string) Tj or 'string'
  const textStringRegex = /\(([^)]+)\)\s*(?:Tj|TJ|')/g;
  let match: RegExpExecArray | null;

  while ((match = textStringRegex.exec(content)) !== null) {
    const rawSnippet = match[1];
    if (rawSnippet) {
      // Decode escaped characters: \(, \), \\, \r, \n, \t
      const unescaped = rawSnippet
        .replace(/\\([()\\])/g, "$1")
        .replace(/\\r/g, "\n")
        .replace(/\\n/g, "\n")
        .split("")
        .filter((ch) => {
          const code = ch.charCodeAt(0);
          return code >= 32 || code === 10 || code === 9;
        })
        .join("")
        .trim();

      if (unescaped.length > 0) {
        textSnippets.push(unescaped);
      }
    }
  }

  // Match bracketed TJ arrays: [(text) 120 (more text)] TJ
  const arrayTjRegex = /\[([^\]]+)\]\s*TJ/g;
  while ((match = arrayTjRegex.exec(content)) !== null) {
    const inner = match[1];
    if (inner) {
      const parts = inner.match(/\(([^)]+)\)/g);
      if (parts) {
        const line = parts
          .map((p) => p.slice(1, -1).replace(/\\([()\\])/g, "$1"))
          .join(" ")
          .trim();
        if (line.length > 0) {
          textSnippets.push(line);
        }
      }
    }
  }

  const combined = textSnippets.join(" ").replace(/\s+/g, " ").trim();
  return combined;
}

/**
 * Safely extracts or synthesizes text content from a stored document.
 * Combines structural metadata and extracted body to ensure optimal RAG vector retrieval.
 */
export async function extractDocumentContent(
  params: ExtractDocumentContentParams,
): Promise<string> {
  const {
    documentName,
    documentType,
    projectId,
    storagePath,
    mimeType,
    tags = [],
    versionNumber = 1,
    changeNotes,
  } = params;

  let bodyContent = "";
  const resolvedPath = storagePath ? resolveStoredFilePath(storagePath) : null;

  if (resolvedPath) {
    try {
      const ext = path.extname(resolvedPath).toLowerCase();
      const isTextMime =
        mimeType?.startsWith("text/") ||
        mimeType === "application/json" ||
        mimeType === "application/xml" ||
        mimeType === "application/csv";

      if (TEXT_EXTENSIONS.has(ext) || isTextMime) {
        const fileBuffer = await fs.promises.readFile(resolvedPath);
        bodyContent = fileBuffer.toString("utf-8").trim();
      } else if (ext === ".pdf" || mimeType === "application/pdf") {
        const fileBuffer = await fs.promises.readFile(resolvedPath);
        bodyContent = extractTextFromPdfBuffer(fileBuffer);
      }
    } catch (err) {
      logger.warn(
        { err, storagePath, resolvedPath, documentName },
        "[DocumentExtractor] Could not extract raw file content from disk, falling back to structured metadata",
      );
    }
  }

  // If file extraction yielded no body (e.g. binary drawings, scanned image PDFs, or missing file),
  // synthesize a rich contextual description so the document remains searchable in RAG
  if (!bodyContent || bodyContent.trim().length === 0) {
    bodyContent = [
      `Project Document: ${documentName}`,
      `Classification: ${documentType.toUpperCase()}`,
      `Discipline / Tags: ${tags.length > 0 ? tags.join(", ") : "Standard"}`,
      `Version: v${versionNumber}`,
      changeNotes ? `Revision Summary: ${changeNotes}` : "",
      `This document is registered in project ${projectId || "active workspace"} as a ${documentType} asset (${mimeType || "binary"}).`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  // Prepend standardized semantic metadata header for high-signal retrieval chunking
  const headerParts = [
    `=== DOCUMENT: ${documentName} ===`,
    `Category: ${documentType}`,
    projectId ? `Project: ${projectId}` : null,
    `Version: v${versionNumber}`,
    tags.length > 0 ? `Tags: ${tags.join(", ")}` : null,
    changeNotes ? `Notes: ${changeNotes}` : null,
    `=== CONTENT ===`,
  ].filter(Boolean);

  const fullContent = `${headerParts.join("\n")}\n\n${bodyContent}`.trim();
  return fullContent;
}
