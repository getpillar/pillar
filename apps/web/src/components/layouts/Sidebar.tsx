import { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  ChevronRight,
  LogOut,
} from "lucide-react";
import { navGroups } from "@/lib/navigation";

export const SidebarContent = ({
  user,
  onLogout,
  isCollapsed = false,
  onToggleCollapse,
}: {
  user: { name?: string; email?: string } | null;
  onLogout: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}) => {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    () => {
      const saved = localStorage.getItem("sidebar-expanded-groups");
      return saved
        ? JSON.parse(saved)
        : {
            ops: true,
            sales: false,
            supply: false,
            assets: false,
            compliance: false,
            system: false,
          };
    },
  );

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => {
      // eslint-disable-next-line security/detect-object-injection
      const next = { ...prev, [id]: !prev[id] };
      localStorage.setItem("sidebar-expanded-groups", JSON.stringify(next));
      return next;
    });
  };

  return (
    <>
      {/* Logo & Collapse Button */}
      <div
        className={`h-16 flex items-center border-b border-[#1A1A1A] shrink-0 transition-all duration-300 ${isCollapsed ? "px-0 justify-center" : "px-6 justify-between"}`}
      >
        <div className="flex items-center gap-3 overflow-hidden">
          <img
            src="/logo-dark.png"
            alt="Pillar Logo"
            className="h-8 w-auto shrink-0"
          />
          <span
            className={`text-white font-medium tracking-tight text-lg transition-all duration-300 whitespace-nowrap ${isCollapsed ? "opacity-0 w-0 pointer-events-none" : "opacity-100 w-auto"}`}
          >
            Pillar
          </span>
        </div>
        {!isCollapsed && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="text-[#94A3B8] hover:text-white transition-colors p-1.5 hover:bg-white/[0.03] rounded-md hidden lg:block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
            title="Collapse Sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronsLeft
              className="h-4 w-4"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {/* Main Collapsible Accordion Navigation */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 py-4 px-3 overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent"
      >
        {isCollapsed ? (
          <div className="space-y-4">
            {navGroups.map((group) => (
              <div
                key={group.id}
                className="space-y-1.5 pt-3 border-t border-[#1A1A1A]/40 first:border-t-0 first:pt-0"
              >
                {group.items.map(({ to, icon: Icon, label }) => (
                  <NavLink
                    key={to}
                    to={to}
                    title={label}
                    aria-label={label}
                    className={({ isActive }) =>
                      `flex items-center justify-center h-8 w-8 mx-auto rounded transition-all duration-300 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] ${
                        isActive
                          ? "text-[#A68B5B] bg-[#A68B5B]/5 border-l-2 border-[#A68B5B]"
                          : "text-[#94A3B8] hover:text-white hover:bg-white/[0.02]"
                      }`
                    }
                  >
                    <Icon
                      className="h-3.5 w-3.5 shrink-0 transition-transform duration-300 group-hover:scale-110"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </NavLink>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {navGroups.map((group) => {
              const isExpanded = Boolean(expandedGroups[group.id]);
              return (
                <div
                  key={group.id}
                  className="border-b border-[#1A1A1A]/30 pb-3 last:border-0 last:pb-0"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isExpanded}
                    aria-controls={`sidebar-group-${group.id}`}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[10px] tracking-[0.2em] text-[#94A3B8] hover:text-white transition-colors uppercase font-bold rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
                  >
                    <span>{group.label}</span>
                    {isExpanded ? (
                      <ChevronDown
                        className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <div
                    id={`sidebar-group-${group.id}`}
                    className={`transition-all duration-300 ease-in-out overflow-hidden space-y-0.5 ${
                      isExpanded
                        ? "max-h-[1000px] opacity-100 mt-2"
                        : "max-h-0 opacity-0 pointer-events-none"
                    }`}
                  >
                    {group.items.map(({ to, icon: Icon, label }) => (
                      <NavLink
                        key={to}
                        to={to}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 text-sm transition-all duration-300 rounded group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] ${
                            isActive
                              ? "text-[#A68B5B] bg-[#A68B5B]/5 border-l-2 border-[#A68B5B] -ml-px"
                              : "text-[#94A3B8] hover:text-white hover:bg-white/[0.02]"
                          }`
                        }
                      >
                        <Icon
                          className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:scale-110"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span className="font-medium tracking-wide whitespace-nowrap">
                          {label}
                        </span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </nav>

      {/* User Profile Footer */}
      <div className="p-4 border-t border-[#1A1A1A] shrink-0">
        {/* Toggle Collapse Button (Centered, Collapsed Mode Only) */}
        {isCollapsed && onToggleCollapse && (
          <div className="flex justify-center mb-4">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="w-8 h-8 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-white/[0.02] border border-[#2A2A2A] rounded-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
              title="Expand Sidebar"
              aria-label="Expand sidebar"
            >
              <ChevronsRight
                className="h-4 w-4"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </button>
          </div>
        )}

        <div
          className={`flex items-center gap-3 p-2 hover:bg-white/[0.02] transition-colors group rounded ${isCollapsed ? "justify-center" : ""}`}
        >
          <div className="w-8 h-8 border border-[#3A3A3A] flex items-center justify-center text-white text-xs font-semibold shrink-0 bg-[#121212] group-hover:border-[#A68B5B]/40 transition-colors rounded-sm">
            {user?.name?.charAt(0) || "U"}
          </div>
          <div
            className={`flex-1 min-w-0 transition-all duration-300 ${isCollapsed ? "opacity-0 w-0 overflow-hidden" : "opacity-100"}`}
          >
            <p className="text-xs text-white font-medium truncate">
              {user?.name || "User"}
            </p>
            <p className="text-[10px] text-[#94A3B8] truncate">{user?.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          title={isCollapsed ? "Sign Out" : undefined}
          aria-label="Sign out"
          className={`flex items-center gap-2 w-full px-2 py-2 mt-2 text-[10px] tracking-[0.1em] text-[#94A3B8] hover:text-[#A68B5B] transition-colors uppercase rounded font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] ${
            isCollapsed ? "justify-center" : ""
          }`}
        >
          <LogOut
            className="h-3.5 w-3.5 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span
            className={`transition-all duration-300 whitespace-nowrap ${isCollapsed ? "opacity-0 w-0 overflow-hidden" : "opacity-100 w-auto"}`}
          >
            Sign Out
          </span>
        </button>
      </div>
    </>
  );
};
