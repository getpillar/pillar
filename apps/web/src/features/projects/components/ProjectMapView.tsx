import React from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";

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

const customIcon = new L.Icon({
  iconUrl:
    "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-gold.png",
  shadowUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

interface ProjectItem {
  id: string;
  name: string;
  status: string;
  description?: string;
  location?: string;
  city?: string;
  projectType?: string;
  latitude?: number;
  longitude?: number;
}

interface ProjectMapViewProps {
  projects: ProjectItem[];
}

// Helper component to auto-fit bounds
const AutoFitBounds: React.FC<{ markers: [number, number][] }> = ({
  markers,
}) => {
  const map = useMap();

  React.useEffect(() => {
    if (markers.length > 0) {
      const bounds = L.latLngBounds(markers);
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    }
  }, [map, markers]);

  return null;
};

export const ProjectMapView: React.FC<ProjectMapViewProps> = ({ projects }) => {
  const mapProjects = projects.filter(
    (p) => typeof p.latitude === "number" && typeof p.longitude === "number",
  );

  const markerPositions = mapProjects.map(
    (p) => [p.latitude!, p.longitude!] as [number, number],
  );

  // Default center (e.g., center of US) if no projects have coords
  const defaultCenter: [number, number] = [39.8283, -98.5795];

  return (
    <div className="h-[600px] w-full rounded overflow-hidden border border-[#1A1A1A] z-0">
      <MapContainer
        center={markerPositions.length > 0 ? markerPositions[0] : defaultCenter}
        zoom={markerPositions.length > 0 ? 12 : 4}
        style={{ height: "100%", width: "100%" }}
        className="z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {markerPositions.length > 0 && (
          <AutoFitBounds markers={markerPositions} />
        )}

        {mapProjects.map((project) => (
          <Marker
            key={project.id}
            position={[project.latitude!, project.longitude!]}
            icon={customIcon}
          >
            <Popup className="project-popup">
              <div className="min-w-[200px]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#A68B5B] bg-[#A68B5B]/10 px-2 py-0.5 rounded-sm">
                    {project.status.replace("_", " ")}
                  </span>
                  <span className="text-[10px] text-gray-500 font-bold uppercase">
                    {project.projectType || "General"}
                  </span>
                </div>
                <h3 className="font-semibold text-gray-900 text-sm mb-1">
                  {project.name}
                </h3>
                <p className="text-xs text-gray-600 mb-3 line-clamp-2">
                  {project.description || "No description provided."}
                </p>
                <Link
                  to={`/projects/${project.id}`}
                  className="inline-flex items-center text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                >
                  View Dashboard
                  <ArrowUpRight className="h-3 w-3 ml-1" />
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
};
