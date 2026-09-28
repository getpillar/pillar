import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";

const UPLOADS_BASE_DIR =
  process.env.UPLOADS_DIR || path.join(process.cwd(), "uploads");

export class StorageService {
  private baseDir: string;

  constructor(baseDir = UPLOADS_BASE_DIR) {
    this.baseDir = baseDir;
    this.ensureDirectoryExists(this.baseDir);
  }

  private ensureDirectoryExists(dirPath: string) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * Save a readable file stream to local storage
   */
  async saveFile(params: {
    tenantId: string;
    projectId: string;
    documentId: string;
    versionNumber: number;
    fileName: string;
    stream: Readable;
  }): Promise<{ storagePath: string; sizeBytes: number }> {
    const { tenantId, projectId, documentId, versionNumber, fileName, stream } =
      params;

    // Sanitize fileName to prevent directory traversal
    const safeFileName = path
      .basename(fileName)
      .replace(/[^a-zA-Z0-9_.-]/g, "_");
    const subFolder = path.join(this.baseDir, tenantId, projectId, documentId);
    this.ensureDirectoryExists(subFolder);

    const relativePath = path.join(
      tenantId,
      projectId,
      documentId,
      `v${versionNumber}_${safeFileName}`,
    );
    const fullPath = path.join(this.baseDir, relativePath);

    let bytesWritten = 0;
    stream.on("data", (chunk: Buffer) => {
      bytesWritten += chunk.length;
    });

    const writeStream = fs.createWriteStream(fullPath);
    await pipeline(stream, writeStream);

    return {
      storagePath: relativePath,
      sizeBytes: bytesWritten,
    };
  }

  /**
   * Get a ReadStream for a stored file
   */
  getFileStream(relativePath: string): fs.ReadStream {
    const fullPath = path.join(this.baseDir, relativePath);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`FILE_NOT_FOUND: ${relativePath}`);
    }
    return fs.createReadStream(fullPath);
  }

  /**
   * Check if a physical file exists on disk
   */
  async fileExists(relativePath: string): Promise<boolean> {
    const fullPath = path.join(this.baseDir, relativePath);
    return fs.existsSync(fullPath);
  }

  /**
   * Delete a stored file from disk
   */
  async deleteFile(relativePath: string): Promise<boolean> {
    const fullPath = path.join(this.baseDir, relativePath);
    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
      return true;
    }
    return false;
  }

  /**
   * Save a buffer (e.g. gzipped audit archive) to cold storage
   */
  async saveArchiveBuffer(
    relativePath: string,
    buffer: Buffer,
  ): Promise<{ storagePath: string; sizeBytes: number }> {
    const fullPath = path.join(this.baseDir, relativePath);
    const parentDir = path.dirname(fullPath);
    this.ensureDirectoryExists(parentDir);

    await fs.promises.writeFile(fullPath, buffer);
    return {
      storagePath: relativePath,
      sizeBytes: buffer.length,
    };
  }
}

export const storageService = new StorageService();
