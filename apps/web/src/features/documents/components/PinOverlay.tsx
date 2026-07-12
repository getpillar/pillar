import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { blueprintsApi } from "@/lib/api";
import { documentKeys } from "@/lib/query-keys";
import { MapPin, X, Check } from "lucide-react";
import type { BlueprintPin, CreateBlueprintPinInput } from "@pillar/shared";

interface PinOverlayProps {
  documentVersionId: string;
  pageNumber: number;
}

export function PinOverlay({ documentVersionId, pageNumber }: PinOverlayProps) {
  const qc = useQueryClient();
  const [creatingPos, setCreatingPos] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [newLabel, setNewLabel] = useState("");

  const pinsQuery = useQuery({
    queryKey: documentKeys.blueprintPins(documentVersionId),
    queryFn: () =>
      blueprintsApi.listPins(documentVersionId).then((r) => r.data.data),
    enabled: !!documentVersionId,
  });

  const createPinMut = useMutation({
    mutationFn: (data: CreateBlueprintPinInput) =>
      blueprintsApi.createPin(data),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: documentKeys.blueprintPins(documentVersionId),
      });
      setCreatingPos(null);
      setNewLabel("");
    },
  });

  const deletePinMut = useMutation({
    mutationFn: (id: string) => blueprintsApi.deletePin(id),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: documentKeys.blueprintPins(documentVersionId),
      });
    },
  });

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only allow creating pins if not clicking an existing one
    if ((e.target as HTMLElement).closest(".pin-marker")) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    setCreatingPos({ x, y });
  };

  const pins: BlueprintPin[] = pinsQuery.data || [];
  const pagePins = pins.filter((p) => p.pageNumber === pageNumber);

  return (
    <div
      className="absolute inset-0 z-20 cursor-crosshair"
      onClick={handleCanvasClick}
    >
      {pagePins.map((pin) => (
        <div
          key={pin.id}
          className="pin-marker absolute group transform -translate-x-1/2 -translate-y-full"
          style={{ left: `${pin.xPercent}%`, top: `${pin.yPercent}%` }}
          onClick={(e) => e.stopPropagation()}
        >
          <MapPin
            className="h-6 w-6 text-[#D4796E] drop-shadow-md cursor-pointer hover:text-[#A68B5B] transition-colors"
            fill="#D4796E"
            fillOpacity={0.2}
          />

          {/* Tooltip */}
          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto z-30 w-48">
            <div className="bg-[#111111] border border-[#1A1A1A] p-2 text-xs text-white shadow-xl relative">
              <p className="break-words">{pin.label}</p>
              <div className="mt-2 pt-2 border-t border-[#1A1A1A] flex justify-end">
                <button
                  onClick={() => deletePinMut.mutate(pin.id)}
                  className="text-[#718096] hover:text-[#D4796E] transition-colors"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-[#111111] border-b border-r border-[#1A1A1A] transform rotate-45" />
            </div>
          </div>
        </div>
      ))}

      {creatingPos && (
        <div
          className="absolute transform -translate-x-1/2 -translate-y-full z-30"
          style={{ left: `${creatingPos.x}%`, top: `${creatingPos.y}%` }}
          onClick={(e) => e.stopPropagation()}
        >
          <MapPin
            className="h-6 w-6 text-[#A68B5B] animate-bounce"
            fill="#A68B5B"
            fillOpacity={0.2}
          />
          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-48 bg-[#111111] border border-[#A68B5B] p-2 shadow-xl">
            <textarea
              autoFocus
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Enter pin note..."
              className="w-full bg-transparent border-none text-xs text-white focus:outline-none resize-none"
              rows={2}
            />
            <div className="flex justify-end gap-2 mt-2 pt-2 border-t border-[#1A1A1A]">
              <button
                onClick={() => setCreatingPos(null)}
                className="text-[#718096] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() =>
                  createPinMut.mutate({
                    documentVersionId,
                    pageNumber,
                    xPercent: creatingPos.x,
                    yPercent: creatingPos.y,
                    label: newLabel,
                  })
                }
                disabled={!newLabel.trim() || createPinMut.isPending}
                className="text-[#4A9079] hover:text-white disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-[#111111] border-b border-r border-[#A68B5B] transform rotate-45" />
          </div>
        </div>
      )}
    </div>
  );
}
