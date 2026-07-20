import React from "react";
import { MapContainer, TileLayer, Circle, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useGeolocation } from "@/features/labor/hooks/useGeolocation";

// TYPE-CAST-REASON: Leaflet default icon URL fix requires private property access
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
  iconUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  shadowUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
});

const userIcon = new L.Icon({
  iconUrl:
    "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png",
  shadowUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

interface GeofenceMapProps {
  projectLat: number;
  projectLng: number;
  radiusMeters: number;
  projectName: string;
}

export const GeofenceMap: React.FC<GeofenceMapProps> = ({
  projectLat,
  projectLng,
  radiusMeters,
  projectName,
}) => {
  const geo = useGeolocation();

  return (
    <div className="h-[400px] w-full rounded-lg overflow-hidden border border-[#1A1A1A] z-0">
      <MapContainer
        center={[projectLat, projectLng]}
        zoom={16}
        style={{ height: "100%", width: "100%" }}
        className="z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Project Geofence */}
        <Circle
          center={[projectLat, projectLng]}
          radius={radiusMeters}
          pathOptions={{
            color: "#A68B5B",
            fillColor: "#A68B5B",
            fillOpacity: 0.2,
          }}
        />
        <Marker position={[projectLat, projectLng]}>
          <Popup>{projectName} Site</Popup>
        </Marker>

        {/* Worker Location */}
        {geo.latitude && geo.longitude && (
          <Marker position={[geo.latitude, geo.longitude]} icon={userIcon}>
            <Popup>
              Your Location <br /> Accuracy: ±{Math.round(geo.accuracy || 0)}m
            </Popup>
          </Marker>
        )}
      </MapContainer>
    </div>
  );
};
