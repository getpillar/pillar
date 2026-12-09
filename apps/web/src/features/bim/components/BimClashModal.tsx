import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";

interface BimClashModalProps {
  isOpen: boolean;
  initialCoords: { x: number; y: number; z: number } | null;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description?: string;
    x: number;
    y: number;
    z: number;
  }) => Promise<void>;
  isSubmitting: boolean;
}

export const BimClashModal = ({
  isOpen,
  initialCoords,
  onClose,
  onSubmit,
  isSubmitting,
}: BimClashModalProps) => {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [x, setX] = useState("0");
  const [y, setY] = useState("0");
  const [z, setZ] = useState("0");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCoords) {
      setX(initialCoords.x.toFixed(2));
      setY(initialCoords.y.toFixed(2));
      setZ(initialCoords.z.toFixed(2));
    }
  }, [initialCoords]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Clash title is required.");
      return;
    }

    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || undefined,
        x: Number(x) || 0,
        y: Number(y) || 0,
        z: Number(z) || 0,
      });
      setTitle("");
      setDescription("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to log clash.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bim-clash-modal-title"
    >
      <div className="w-full max-w-md bg-[#141414] border border-[#2A2A2A] rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#222]">
          <h2
            id="bim-clash-modal-title"
            className="text-base font-semibold text-white flex items-center gap-2"
          >
            <AlertTriangle className="h-4 w-4 text-[#A68B5B]" />
            Log 3D Coordination Clash
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clash modal"
            className="p-1 text-[#8A8A8A] hover:text-white rounded"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label
              htmlFor="clash-title"
              className="block text-xs text-[#A3A3A3] mb-1"
            >
              Clash Summary
            </label>
            <input
              id="clash-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. HVAC Trunk intersects Beam B1"
              className="w-full px-3 py-2 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-sm text-white focus:outline-none focus:border-[#A68B5B]"
            />
          </div>

          <div>
            <label
              htmlFor="clash-description"
              className="block text-xs text-[#A3A3A3] mb-1"
            >
              Notes / Trade Resolution
            </label>
            <textarea
              id="clash-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe clearance conflict or required penetration..."
              className="w-full px-3 py-2 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-sm text-white focus:outline-none focus:border-[#A68B5B]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="clash-x"
                className="block text-[11px] text-[#8A8A8A] mb-1"
              >
                X (m)
              </label>
              <input
                id="clash-x"
                type="number"
                step="0.01"
                value={x}
                onChange={(e) => setX(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-xs text-white focus:outline-none focus:border-[#A68B5B]"
              />
            </div>
            <div>
              <label
                htmlFor="clash-y"
                className="block text-[11px] text-[#8A8A8A] mb-1"
              >
                Y (m)
              </label>
              <input
                id="clash-y"
                type="number"
                step="0.01"
                value={y}
                onChange={(e) => setY(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-xs text-white focus:outline-none focus:border-[#A68B5B]"
              />
            </div>
            <div>
              <label
                htmlFor="clash-z"
                className="block text-[11px] text-[#8A8A8A] mb-1"
              >
                Z (m)
              </label>
              <input
                id="clash-z"
                type="number"
                step="0.01"
                value={z}
                onChange={(e) => setZ(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-[#0B0B0B] border border-[#2E2E2E] rounded text-xs text-white focus:outline-none focus:border-[#A68B5B]"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-400 bg-red-950/40 border border-red-900/50 rounded px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[#A3A3A3] hover:text-white border border-[#2E2E2E] rounded"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-medium bg-[#A68B5B] hover:bg-[#B89D6D] text-black rounded flex items-center gap-2 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Clash Marker
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
