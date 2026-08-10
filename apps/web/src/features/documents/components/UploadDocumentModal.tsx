import { useState, useRef } from "react";
import { X, UploadCloud, FileText } from "lucide-react";
import type { DocumentFolderType } from "@pillar/shared";

interface UploadDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  folderId?: string | null;
  onUpload: (formData: FormData) => Promise<void>;
}

export function UploadDocumentModal({
  isOpen,
  onClose,
  projectId,
  folderId,
  onUpload,
}: UploadDocumentModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [docName, setDocName] = useState("");
  const [docType, setDocType] = useState<DocumentFolderType>("file");
  const [tags, setTags] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      setFile(selected);
      if (!docName) {
        setDocName(selected.name);
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const selected = e.dataTransfer.files[0];
      setFile(selected);
      if (!docName) {
        setDocName(selected.name);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !projectId) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("projectId", projectId);
      if (folderId) formData.append("folderId", folderId);
      formData.append("name", docName || file.name);
      formData.append("type", docType);
      if (tags) formData.append("tags", tags);

      await onUpload(formData);
      setFile(null);
      setDocName("");
      setTags("");
      onClose();
    } catch (error) {
      console.error("Failed to upload document:", error);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#12161F] border border-[#1E2638] rounded-xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1E2638] pb-4">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <UploadCloud className="h-5 w-5 text-[#A68B5B]" /> Upload Physical
            Document
          </h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* File Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-[#2D3748] hover:border-[#A68B5B] bg-[#0A0D14] rounded-xl p-6 text-center cursor-pointer transition-all"
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
            />
            {file ? (
              <div className="flex items-center justify-center gap-3 text-emerald-400 font-medium text-sm">
                <FileText className="h-6 w-6 shrink-0" />
                <span className="truncate max-w-xs">{file.name}</span>
                <span className="text-xs text-gray-500 font-mono">
                  ({(file.size / (1024 * 1024)).toFixed(2)} MB)
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <UploadCloud className="h-8 w-8 text-[#A68B5B] mx-auto" />
                <p className="text-sm font-medium text-gray-200">
                  Click to browse or drag & drop file here
                </p>
                <p className="text-xs text-gray-500">
                  Supports PDF, CAD, DWG, DOCX, XLSX, Images up to 50MB
                </p>
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-300 block mb-1">
              Document Display Name
            </label>
            <input
              type="text"
              required
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              placeholder="e.g. Structural Foundation Specs Rev 2"
              className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-white focus:outline-none focus:border-[#A68B5B] text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-gray-300 block mb-1">
                Document Classification
              </label>
              <select
                value={docType}
                onChange={(e) =>
                  setDocType(e.target.value as DocumentFolderType)
                }
                className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-white focus:outline-none focus:border-[#A68B5B] text-sm"
              >
                <option value="file">General File</option>
                <option value="blueprint">Blueprint / CAD</option>
                <option value="contract">Contract</option>
                <option value="invoice">Invoice</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-300 block mb-1">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="mep, structural, 2026"
                className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-white focus:outline-none focus:border-[#A68B5B] text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1E2638]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-gray-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!file || isUploading}
              className="px-5 py-2 bg-[#A68B5B] text-black font-bold text-xs rounded-lg hover:bg-[#b89b6c] transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {isUploading ? (
                <>
                  <div className="h-3 w-3 animate-spin rounded-full border-2 border-black border-t-transparent" />
                  Uploading...
                </>
              ) : (
                "Upload File"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
