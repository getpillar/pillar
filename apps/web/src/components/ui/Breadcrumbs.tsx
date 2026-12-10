import { Link, useLocation } from "react-router-dom";
import { ChevronRight, Home } from "lucide-react";
import { useBreadcrumbStore } from "@/stores/useBreadcrumbStore";

// Simple mapping for common routes
const routeMap: Record<string, string> = {
  projects: "Projects",
  reports: "Reports",
  dashboard: "Dashboard",
  vendors: "Vendors",
  "vendor-risk": "Vendor Risk",
  finance: "Finance",
  compliance: "Compliance",
  documents: "Documents",
  team: "Team",
  settings: "Settings",
  equipment: "Equipment",
  rfis: "RFIs",
  submittals: "Submittals",
  "toolbox-talks": "Toolbox Talks",
  inspections: "Inspections",
  "change-orders": "Change Orders",
  "purchase-orders": "Purchase Orders",
};

const isUUID = (str: string) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    str,
  );
};

export function Breadcrumbs() {
  const location = useLocation();
  const entityNames = useBreadcrumbStore((state) => state.entityNames);

  const paths = location.pathname.split("/").filter((p) => p !== "");

  // If we are at the root or dashboard, maybe don't show full breadcrumb or just show Home
  if (paths.length === 0 || (paths.length === 1 && paths[0] === "dashboard")) {
    return null;
  }

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center space-x-2 text-sm text-[#94A3B8] mb-6"
    >
      <Link
        to="/dashboard"
        aria-label="Dashboard home"
        className="hover:text-white transition-colors flex items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
      >
        <Home className="w-4 h-4" aria-hidden="true" />
      </Link>

      {paths.map((path, index) => {
        const routeTo = `/${paths.slice(0, index + 1).join("/")}`;
        const isLast = index === paths.length - 1;

        // Determine label
        let label = path;
        // eslint-disable-next-line security/detect-object-injection
        if (routeMap[path]) {
          // eslint-disable-next-line security/detect-object-injection
          label = routeMap[path];
        } else if (isUUID(path)) {
          // If we have it in the store, use it. Otherwise, truncate it.
          // eslint-disable-next-line security/detect-object-injection
          label = entityNames[path] || `${path.substring(0, 8)}...`;
        } else {
          // Capitalize standard paths we might have missed
          label =
            path.charAt(0).toUpperCase() + path.slice(1).replace(/-/g, " ");
        }

        return (
          <div key={path} className="flex items-center space-x-2">
            <ChevronRight
              className="w-4 h-4 text-[#64748B]"
              aria-hidden="true"
            />
            {isLast ? (
              <span
                aria-current="page"
                className="text-white font-medium truncate max-w-[200px] sm:max-w-xs"
              >
                {label}
              </span>
            ) : (
              <Link
                to={routeTo}
                className="hover:text-white transition-colors truncate max-w-[150px] sm:max-w-[200px] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
              >
                {label}
              </Link>
            )}
          </div>
        );
      })}
    </nav>
  );
}
