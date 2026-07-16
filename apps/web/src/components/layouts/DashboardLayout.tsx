import { useState, useEffect } from "react";
import { Outlet, NavLink, useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  FolderKanban,
  Users,
  Settings,
  LogOut,
  Clock,
  Bell,
  BarChart3,
  FileText,
  Briefcase,
  HardHat,
  Receipt,
  FolderOpen,
  ShieldAlert,
  Store,
  ShieldCheck,
  CalendarClock,
  Menu,
  X,
  Trophy,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { useAuthStore } from "@/features/auth";
import { NetworkStatus } from "@/components/ui/NetworkStatus";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { Breadcrumbs } from "@/components/ui";
import { NotificationBell } from "@/features/notifications";

const navGroups = [
  {
    label: "Operations",
    id: "ops",
    items: [
      { to: "/dashboard", icon: LayoutDashboard, label: "Overview" },
      { to: "/projects", icon: FolderKanban, label: "Projects" },
      { to: "/daily-reports", icon: FileText, label: "Daily Reports" },
      { to: "/safety-incidents", icon: ShieldAlert, label: "Safety Alerts" },
      { to: "/activity", icon: Clock, label: "Activity Logs" },
      { to: "/notifications", icon: Bell, label: "Notifications" },
    ],
  },
  {
    label: "Sales & CRM",
    id: "sales",
    items: [{ to: "/crm/leads", icon: Users, label: "CRM Pipeline" }],
  },
  {
    label: "Supply Chain",
    id: "supply",
    items: [
      { to: "/subcontractors", icon: Briefcase, label: "Contractors" },
      { to: "/workers", icon: Users, label: "Workers" },
      { to: "/vendors", icon: Store, label: "Vendors" },
      { to: "/vendor-risk", icon: ShieldCheck, label: "Vendor Risk" },
      {
        to: "/capacity-planner",
        icon: CalendarClock,
        label: "Capacity Planner",
      },
      { to: "/subcontractor-analytics", icon: Trophy, label: "Leaderboard" },
    ],
  },
  {
    label: "Assets & Finance",
    id: "assets",
    items: [
      { to: "/expenses", icon: Receipt, label: "Expenses" },
      { to: "/budget-analytics", icon: BarChart3, label: "Budget Analytics" },
      { to: "/equipment", icon: HardHat, label: "Equipment" },
      { to: "/documents", icon: FolderOpen, label: "Documents" },
    ],
  },
  {
    label: "System",
    id: "system",
    items: [
      { to: "/settings/team", icon: Users, label: "Team Settings" },
      { to: "/settings", icon: Settings, label: "General Settings" },
    ],
  },
];

const SidebarContent = ({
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
            supply: false,
            assets: false,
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
            onClick={onToggleCollapse}
            className="text-[#4A5568] hover:text-white transition-colors p-1.5 hover:bg-white/[0.03] rounded-md hidden lg:block"
            title="Collapse Sidebar"
          >
            <ChevronsLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Main Collapsible Accordion Navigation */}
      <nav className="flex-1 py-4 px-3 overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent">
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
                    className={({ isActive }) =>
                      `flex items-center justify-center h-8 w-8 mx-auto rounded transition-all duration-300 group ${
                        isActive
                          ? "text-[#A68B5B] bg-[#A68B5B]/5 border-l-2 border-[#A68B5B]"
                          : "text-[#718096] hover:text-white hover:bg-white/[0.02]"
                      }`
                    }
                  >
                    <Icon
                      className="h-3.5 w-3.5 shrink-0 transition-transform duration-300 group-hover:scale-110"
                      strokeWidth={1.5}
                    />
                  </NavLink>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {navGroups.map((group) => {
              const isExpanded = expandedGroups[group.id];
              return (
                <div
                  key={group.id}
                  className="border-b border-[#1A1A1A]/30 pb-3 last:border-0 last:pb-0"
                >
                  <button
                    onClick={() => toggleGroup(group.id)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[10px] tracking-[0.2em] text-[#4A5568] hover:text-zinc-300 transition-colors uppercase font-bold focus:outline-none"
                  >
                    <span>{group.label}</span>
                    {isExpanded ? (
                      <ChevronDown
                        className="h-3.5 w-3.5 shrink-0 text-[#3A3A3A]"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-[#3A3A3A]"
                        strokeWidth={1.5}
                      />
                    )}
                  </button>

                  <div
                    className={`transition-all duration-300 ease-in-out overflow-hidden space-y-0.5 ${
                      isExpanded
                        ? "max-h-[320px] opacity-100 mt-2"
                        : "max-h-0 opacity-0 pointer-events-none"
                    }`}
                  >
                    {group.items.map(({ to, icon: Icon, label }) => (
                      <NavLink
                        key={to}
                        to={to}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 text-sm transition-all duration-300 rounded group ${
                            isActive
                              ? "text-[#A68B5B] bg-[#A68B5B]/5 border-l-2 border-[#A68B5B] -ml-px"
                              : "text-[#718096] hover:text-white hover:bg-white/[0.02]"
                          }`
                        }
                      >
                        <Icon
                          className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:scale-110"
                          strokeWidth={1.5}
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
              onClick={onToggleCollapse}
              className="w-8 h-8 flex items-center justify-center text-[#4A5568] hover:text-white hover:bg-white/[0.02] border border-[#1D1D1D] rounded-md transition-all duration-200"
              title="Expand Sidebar"
            >
              <ChevronsRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        )}

        <div
          className={`flex items-center gap-3 p-2 hover:bg-white/[0.02] transition-colors cursor-pointer group rounded ${isCollapsed ? "justify-center" : ""}`}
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
            <p className="text-[10px] text-[#4A5568] truncate">{user?.email}</p>
          </div>
        </div>

        <button
          onClick={onLogout}
          title={isCollapsed ? "Sign Out" : undefined}
          className={`flex items-center gap-2 w-full px-2 py-2 mt-2 text-[10px] tracking-[0.1em] text-[#4A5568] hover:text-[#A68B5B] transition-colors uppercase rounded font-bold ${
            isCollapsed ? "justify-center" : ""
          }`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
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

export function DashboardLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem("sidebar-collapsed") === "true";
  });

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("sidebar-collapsed", String(next));
      return next;
    });
  };

  // Close mobile menu when route changes
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="flex h-screen bg-[#0A0A0A]">
      {/* Mobile & Tablet Drawer Navigation */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 transition-opacity"
            onClick={() => setIsMobileMenuOpen(false)}
          />

          {/* Drawer */}
          <div className="relative flex w-64 flex-col bg-[#0A0A0A] border-r border-[#1A1A1A] animate-in slide-in-from-left duration-300">
            <div className="absolute top-0 right-0 -mr-12 pt-4">
              <button
                className="ml-1 flex h-10 w-10 items-center justify-center focus:outline-none"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <X className="h-6 w-6 text-white" />
              </button>
            </div>
            <SidebarContent
              user={user}
              onLogout={handleLogout}
              isCollapsed={false}
            />
          </div>
        </div>
      )}

      {/* Ultra-Slim Obsidian Sidebar (Desktop) */}
      <aside
        className={`bg-[#0A0A0A] border-r border-[#1A1A1A] hidden lg:flex flex-col transition-all duration-300 shrink-0 ${isCollapsed ? "w-16" : "w-60"}`}
      >
        <SidebarContent
          user={user}
          onLogout={handleLogout}
          isCollapsed={isCollapsed}
          onToggleCollapse={toggleCollapse}
        />
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Header - Responsive & Glassmorphic */}
        <header className="h-16 bg-[#0A0A0A]/90 backdrop-blur-md border-b border-[#1A1A1A] flex items-center justify-between px-6 shrink-0 sticky top-0 z-40">
          <div className="flex items-center gap-4">
            {/* Hamburger Menu Toggle */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 -ml-2 text-[#718096] hover:text-white lg:hidden focus:outline-none"
            >
              <Menu className="h-6 w-6" strokeWidth={1.5} />
            </button>

            {/* Search */}
            <div className="relative w-48 md:w-80 hidden sm:block">
              <CommandPalette />
            </div>
          </div>

          {/* Right side actions */}
          <div className="flex items-center gap-4 md:gap-6">
            <div className="sm:hidden relative w-32">
              <CommandPalette />
            </div>

            <div className="hidden sm:block">
              <NotificationBell />
            </div>

            <div className="h-6 w-px bg-[#1A1A1A] hidden sm:block" />

            <button
              onClick={() => navigate("/projects?create=true")}
              className="flex items-center gap-2 px-4 py-2 border border-[#A68B5B] text-[#A68B5B] text-xs font-semibold tracking-wider uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-300 rounded"
            >
              <FolderKanban className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span className="hidden md:inline">New Project</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto bg-[#111111] p-6 md:p-8">
          <Breadcrumbs />
          <Outlet />
        </main>
      </div>
      <NetworkStatus />
    </div>
  );
}
