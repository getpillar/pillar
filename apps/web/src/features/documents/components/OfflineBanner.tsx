import { WifiOff } from "lucide-react";
import { useOfflineBlueprints } from "@/features/documents/hooks/useOfflineBlueprints";

export function OfflineBanner() {
  const { isOffline } = useOfflineBlueprints();

  if (!isOffline) return null;

  return (
    <div className="bg-[#A68B5B] text-[#0A0A0A] px-4 py-2 flex items-center justify-center gap-2 text-sm font-medium">
      <WifiOff className="h-4 w-4" />
      You are offline — viewing cached blueprints.
    </div>
  );
}
