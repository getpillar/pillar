import { useState, type FormEvent } from "react";
import { X, Upload, Link2, Box, Loader2 } from "lucide-react";
import { buildSampleStructuralBayGlb } from "@/features/bim/utils/sampleGltfBuilder";

interface BimUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploadFile: (formData: FormData) => Promise<void>;
  onCreateByUrl: (payload: {
    name: string;
    fileUrl: string;
    version: number;
    urn?: string | null;
  }) => Promise<void>;
  isSubmitting: boolean;
}

export const BimUploadModal = ({
  isOpen,
  onClose,
  onUploadFile,
  onCreateByUrl,
  isSubmitting,
}: BimUploadModalProps) => {
  const [mode, setMode] = useState<"file" | "url">("file");
  const [name, setName] = useState("");
  const [version, setVersion] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState("");
  const [urn, setUrn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isBuildingSample, setIsBuildingSample] = useState(false);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setError(null);
    setFile(null);
    setName("");
    setFileUrl("");
    setUrn("");
    setVersion(1);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      if (mode === "file") {
        if (!file) {
          setError("Please select a .glb, .gltf, or .ifc model file.");
          return;
        }
        const formData = new FormData();
        formData.append("file", file);
        formData.append(
          "name",
          name.trim() || file.name.replace(/\.[^.]+$/, ""),
        );
        formData.append("version", String(version));
        if (urn.trim()) {
          formData.append("urn", urn.trim());
        }
        await onUploadFile(formData);
        resetAndClose();
      } else {
        if (!name.trim() || !fileUrl.trim()) {
          setError("Model name and valid URL are required.");
          return;
        }
        await onCreateByUrl({
          name: name.trim(),
          fileUrl: fileUrl.trim(),
          version,
          urn: urn.trim() || null,
        });
        resetAndClose();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to register BIM model.",
      );
    }
  };

  const handleUploadSample = async () => {
    setError(null);
    setIsBuildingSample(true);
    try {
      const glbBuffer = await buildSampleStructuralBayGlb();
      const sampleFile = new File([glbBuffer], "structural-bay-sample.glb", {
        type: "model/gltf-binary",
      });
      const formData = new FormData();
      formData.append("file", sampleFile);
      formData.append("name", name.trim() || "Structural Bay L1 (Sample GLB)");
      formData.append("version", String(version));
      await onUploadFile(formData);
      resetAndClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate and upload sample GLB model.",
      );
    } finally {
      setIsBuildingSample(false);
    }
  };

  const busy = isSubmitting || isBuildingSample;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bim-upload-modal-title"
    >
      <div className="w-full max-w-lg bg-[#141414] border border-[#2A2A2A] rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#222]">
          <h2
            id="bim-upload-modal-title"
            className="text-base font-semibold text-white flex items-center gap-2"
          >
            <Box className="h-4 w-4 text-[#A68B5B]" />
            Add 3D BIM Model
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close upload modal"
            className="p-1 text-[#8A8A8A] hover:text-white rounded"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#0B0B0B] border border-[#222] rounded">
            <button
              type="button"
              onClick={() => setMode("file")}
              className={`flex items-center justify-center gap-2 py-1.5 text-xs font-medium rounded transition-colors ${
                mode === "file"
                  ? "bg-[#1F1F1F] text-white border border-[#A68B5B]/40"
                  : "text-[#8A8A8A] hover:text-white"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Upload File (.glb/.gltf/.ifc)
            </button>
            <button
              type="button"
              onClick={() => setMode("url")}
              className={`flex items-center justify-center gap-2 py-1.5 text-xs font-medium rounded transition-colors ${
                mode === "url"
                  ? "bg-[#1F1F1F] text-white border border-[#A68B5B]/40"
                  : "text-[#8A8A8A] hover:text-white"
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              External Model URL
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label
                htmlFor="bim-model-name"
                className="block text-xs text-[#A3A3A3] mb-1"
              >
                Model Name
              </label>
              <input
                id="bim-model-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tower Structural Core Rev 2"
                className="w-full px-3 py-2 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-sm text-white focus:outline-none focus:border-[#A68B5B]"
              />
            </div>
            <div>
              <label
                htmlFor="bim-model-version"
                className="block text-xs text-[#A3A3A3] mb-1"
              >
                Version
              </label>
              <input
                id="bim-model-version"
                type="number"
                min={1}
                value={version}
                onChange={(e) =>
                  setVersion(Math.max(1, Number(e.target.value) || 1))
                }
                className="w-full px-3 py-2 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-sm text-white focus:outline-none focus:border-[#A68B5B]"
              />
            </div>
          </div>

          {mode === "file" ? (
            <div className="space-y-3">
              <label
                htmlFor="bim-model-file"
                className="block text-xs text-[#A3A3A3]"
              >
                3D Model File (`.glb` / `.gltf` render interactively in WebGL;
                `.ifc` stores metadata)
              </label>
              <input
                id="bim-model-file"
                type="file"
                accept=".glb,.gltf,.ifc"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-[#A3A3A3] file:mr-3 file:py-2 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-[#222] file:text-white hover:file:bg-[#2E2E2E]"
              />
              <div className="pt-2 border-t border-[#222] flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#8A8A8A]">
                  Need a test fixture right away?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUploadSample()}
                  className="px-3 py-1.5 text-xs bg-[#A68B5B]/15 text-[#D4B982] border border-[#A68B5B]/40 rounded hover:bg-[#A68B5B]/25 transition-colors disabled:opacity-50"
                >
                  {isBuildingSample
                    ? "Generating .glb..."
                    : "Upload Sample Bay (.glb)"}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="bim-model-url"
                  className="block text-xs text-[#A3A3A3] mb-1"
                >
                  Model File URL (.glb / .gltf / .ifc)
                </label>
                <input
                  id="bim-model-url"
                  type="url"
                  value={fileUrl}
                  onChange={(e) => setFileUrl(e.target.value)}
                  placeholder="https://cdn.example.com/models/tower.glb"
                  className="w-full px-3 py-2 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>
              <div>
                <label
                  htmlFor="bim-model-urn"
                  className="block text-xs text-[#A3A3A3] mb-1"
                >
                  External URN (Optional)
                </label>
                <input
                  id="bim-model-urn"
                  type="text"
                  value={urn}
                  onChange={(e) => setUrn(e.target.value)}
                  placeholder="urn:adsk.objects:..."
                  className="w-full px-3 py-2 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-red-400 bg-red-950/40 border border-red-900/50 rounded px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="px-4 py-2 text-xs text-[#A3A3A3] hover:text-white border border-[#2E2E2E] rounded"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-[#A68B5B] hover:bg-[#B89D6D] text-black rounded flex items-center gap-2 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === "file" ? "Upload Model" : "Save Model"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
