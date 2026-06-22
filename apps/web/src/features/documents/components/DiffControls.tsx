import { ZoomIn, ZoomOut, Maximize } from "lucide-react";
import type { DiffOptions } from "@pillar/shared";

interface DiffControlsProps {
  options: DiffOptions;
  onOptionsChange: (options: DiffOptions) => void;
  stats: {
    changePercent: number;
    addedPixels: number;
    removedPixels: number;
  } | null;
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
}

export function DiffControls({
  options,
  onOptionsChange,
  stats,
  scale,
  onZoomIn,
  onZoomOut,
  onResetZoom,
}: DiffControlsProps) {
  return (
    <div className="h-14 bg-[#0A0A0A] border-t border-[#1A1A1A] flex items-center justify-between px-6">
      {/* Toggles */}
      <div className="flex items-center gap-6">
        <label className="flex items-center gap-2 cursor-pointer group">
          <input
            type="checkbox"
            checked={options.showAdditions}
            onChange={(e) =>
              onOptionsChange({ ...options, showAdditions: e.target.checked })
            }
            className="accent-[#4A9079] w-4 h-4"
          />
          <span className="text-sm text-[#4A5568] group-hover:text-white transition-colors">
            <span className="inline-block w-2 h-2 bg-[#4A9079] rounded-full mr-1.5 opacity-50" />
            Show Additions
          </span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer group">
          <input
            type="checkbox"
            checked={options.showDeletions}
            onChange={(e) =>
              onOptionsChange({ ...options, showDeletions: e.target.checked })
            }
            className="accent-[#D4796E] w-4 h-4"
          />
          <span className="text-sm text-[#4A5568] group-hover:text-white transition-colors">
            <span className="inline-block w-2 h-2 bg-[#D4796E] rounded-full mr-1.5 opacity-50" />
            Show Deletions
          </span>
        </label>
      </div>

      {/* Stats */}
      {stats && (
        <div className="flex items-center gap-4 text-xs font-mono bg-[#111111] px-3 py-1.5 rounded border border-[#1A1A1A]">
          <span className="text-white">{stats.changePercent}% Changed</span>
          <div className="w-px h-3 bg-[#1A1A1A]" />
          <span className="text-[#4A9079]">
            +{stats.addedPixels.toLocaleString()} px
          </span>
          <div className="w-px h-3 bg-[#1A1A1A]" />
          <span className="text-[#D4796E]">
            -{stats.removedPixels.toLocaleString()} px
          </span>
        </div>
      )}

      {/* Zoom */}
      <div className="flex items-center gap-2 bg-[#111111] border border-[#1A1A1A] p-1 rounded">
        <button
          onClick={onZoomOut}
          className="p-1.5 text-[#718096] hover:text-white transition-colors"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="text-xs text-white font-mono min-w-[4ch] text-center">
          {Math.round(scale * 100)}%
        </span>
        <button
          onClick={onZoomIn}
          className="p-1.5 text-[#718096] hover:text-white transition-colors"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <div className="w-px h-4 bg-[#1A1A1A] mx-1" />
        <button
          onClick={onResetZoom}
          className="p-1.5 text-[#718096] hover:text-white transition-colors"
        >
          <Maximize className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
