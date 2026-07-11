import React from "react";
import { useGeolocation } from "@/features/labor/hooks/useGeolocation";

interface ClockButtonProps {
  type: "in" | "out";
  projectLat: number;
  projectLng: number;
  radiusMeters: number;
  isClockedIn: boolean;
  onClockEvent: (
    lat: number,
    lng: number,
    accuracy: number,
    withinFence: boolean,
  ) => void;
  isLoading: boolean;
}

export const ClockButton: React.FC<ClockButtonProps> = ({
  type,
  projectLat,
  projectLng,
  radiusMeters,
  isClockedIn,
  onClockEvent,
  isLoading,
}) => {
  const geo = useGeolocation();

  const isWithinGeofence = () => {
    if (!geo.latitude || !geo.longitude) return false;
    const R = 6371000;
    const dLat = ((projectLat - geo.latitude) * Math.PI) / 180;
    const dLng = ((projectLng - geo.longitude) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((geo.latitude * Math.PI) / 180) *
        Math.cos((projectLat * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    const distance = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return distance <= radiusMeters;
  };

  const withinFence = isWithinGeofence();
  const geoReady = geo.latitude !== null && geo.longitude !== null;

  const handleAction = () => {
    if (geoReady) {
      onClockEvent(
        geo.latitude!,
        geo.longitude!,
        geo.accuracy || 0,
        withinFence,
      );
    }
  };

  return (
    <div className="flex flex-col items-center p-6 bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg">
      <div className="mb-4 text-sm text-gray-400 h-6 flex items-center justify-center">
        {geo.loading ? (
          <span className="flex items-center gap-2">
            <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
            Acquiring GPS...
          </span>
        ) : geo.error ? (
          <span className="text-red-500">GPS Error: {geo.error}</span>
        ) : (
          <span
            className={`flex items-center gap-2 font-medium ${withinFence ? "text-green-400" : "text-orange-400"}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${withinFence ? "bg-green-500" : "bg-orange-500 animate-pulse"}`}
            ></span>
            {withinFence ? "Inside Job Site" : "Outside Geofence"}
          </span>
        )}
      </div>

      <button
        onClick={handleAction}
        disabled={
          isLoading ||
          geo.loading ||
          !!geo.error ||
          (type === "in" && isClockedIn) ||
          (type === "out" && !isClockedIn)
        }
        className={`w-48 h-48 rounded-full text-2xl font-bold transition-all shadow-xl disabled:opacity-50 disabled:cursor-not-allowed
          ${
            type === "in"
              ? "bg-gradient-to-br from-green-500 to-green-700 hover:from-green-400 hover:to-green-600 text-white shadow-green-900/50"
              : "bg-gradient-to-br from-[#A68B5B] to-[#8A7048] hover:from-[#B89C6B] hover:to-[#9B7D4F] text-black shadow-orange-900/50"
          }`}
      >
        {isLoading ? "Wait..." : type === "in" ? "Clock IN" : "Clock OUT"}
      </button>

      <div className="mt-4 text-xs text-gray-500 h-4">
        {geo.accuracy && `GPS Accuracy: ±${Math.round(geo.accuracy)}m`}
      </div>
    </div>
  );
};
