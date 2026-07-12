import { useQuery } from "@tanstack/react-query";
import { revisionOverlayApi } from "@/lib/api";
import { documentKeys } from "@/lib/query-keys";
import { Layers } from "lucide-react";

interface VersionSelectorProps {
  documentId: string;
  versionA: number | null;
  versionB: number | null;
  onVersionAChange: (v: number) => void;
  onVersionBChange: (v: number) => void;
}

export function VersionSelector({
  documentId,
  versionA,
  versionB,
  onVersionAChange,
  onVersionBChange,
}: VersionSelectorProps) {
  const versionsQuery = useQuery({
    queryKey: documentKeys.versions(documentId!),
    queryFn: () =>
      revisionOverlayApi.listVersions(documentId).then((r) => r.data.data),
    enabled: !!documentId,
  });

  const versions = versionsQuery.data || [];

  return (
    <div className="flex items-center gap-4 bg-[#111111] p-3 border border-[#1A1A1A] rounded">
      <div className="flex items-center gap-2 border-r border-[#1A1A1A] pr-4">
        <Layers className="h-4 w-4 text-[#A68B5B]" />
        <span className="text-sm font-medium text-white uppercase tracking-wider">
          Compare
        </span>
      </div>

      <div className="flex items-center gap-2">
        <label className="text-xs text-[#718096]">Base (v1)</label>
        <select
          value={versionA || ""}
          onChange={(e) => onVersionAChange(Number(e.target.value))}
          className="bg-[#0A0A0A] border border-[#1A1A1A] text-sm text-white px-2 py-1 rounded focus:outline-none focus:border-[#A68B5B]"
        >
          <option value="" disabled>
            Select version
          </option>
          {versions.map((v) => (
            <option key={v.id} value={v.versionNumber}>
              Version {v.versionNumber} (
              {new Date(v.createdAt).toLocaleDateString()})
            </option>
          ))}
        </select>
      </div>

      <div className="text-[#4A5568]">vs</div>

      <div className="flex items-center gap-2">
        <label className="text-xs text-[#718096]">Revised (v2)</label>
        <select
          value={versionB || ""}
          onChange={(e) => onVersionBChange(Number(e.target.value))}
          className="bg-[#0A0A0A] border border-[#1A1A1A] text-sm text-white px-2 py-1 rounded focus:outline-none focus:border-[#A68B5B]"
        >
          <option value="" disabled>
            Select version
          </option>
          {versions.map((v) => (
            <option key={v.id} value={v.versionNumber}>
              Version {v.versionNumber} (
              {new Date(v.createdAt).toLocaleDateString()})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
