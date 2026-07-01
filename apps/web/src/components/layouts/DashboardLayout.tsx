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
} from "lucide-react";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { NetworkStatus } from "../ui/NetworkStatus";
import { CommandPalette } from "../ui/CommandPalette";
import { Breadcrumbs } from "../ui";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";

const navItems = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Overview" },
  { to: "/projects", icon: FolderKanban, label: "Projects" },
  { to: "/equipment", icon: HardHat, label: "Equipment" },
  { to: "/documents", icon: FolderOpen, label: "Documents" },
  { to: "/expenses", icon: Receipt, label: "Expenses" },
  { to: "/budget-analytics", icon: BarChart3, label: "Analytics" },
  { to: "/subcontractor-analytics", icon: Trophy, label: "Leaderboard" },
  { to: "/subcontractors", icon: Briefcase, label: "Contractors" },
  { to: "/daily-reports", icon: FileText, label: "Reports" },
  { to: "/safety-incidents", icon: ShieldAlert, label: "Safety" },
  { to: "/activity", icon: Clock, label: "Activity" },
  { to: "/notifications", icon: Bell, label: "Notifications" },
];

const supplyChainItems = [
  { to: "/workers", icon: Users, label: "Workers" },
  { to: "/vendors", icon: Store, label: "Vendors" },
  { to: "/vendor-risk", icon: ShieldCheck, label: "Vendor Risk" },
  { to: "/capacity-planner", icon: CalendarClock, label: "Capacity" },
];

const secondaryNavItems = [
  { to: "/settings/team", icon: Users, label: "Team" },
  { to: "/settings", icon: Settings, label: "Settings" },
];

const SidebarContent = ({
  user,
  onLogout,
}: {
  user: any;
  onLogout: () => void;
}) => (
  <>
    {/* Logo */}
    <div className="h-20 flex items-center px-6 border-b border-[#1A1A1A] shrink-0">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 border border-[#3A3A3A] flex items-center justify-center">
          <span className="text-white font-medium text-lg tracking-tighter">
            B
          </span>
        </div>
        <div>
          <span className="text-white font-medium tracking-tight block">
            Pillar
          </span>
          <span className="text-[10px] tracking-[0.2em] text-[#4A5568] uppercase">
            Atrium
          </span>
        </div>
      </div>
    </div>

    {/* Main Navigation */}
    <nav className="flex-1 py-6 px-4 overflow-y-auto">
      <p className="text-[10px] tracking-[0.2em] text-[#4A5568] uppercase px-3 mb-4">
        Navigation
      </p>
      <div className="space-y-1">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 text-sm transition-all duration-300 group ${
                isActive
                  ? "text-[#A68B5B] bg-[#A68B5B]/5 border-l-2 border-[#A68B5B] -ml-px"
                  : "text-[#718096] hover:text-white hover:bg-white/[0.02]"
              }`
            }
          >
            <Icon className="h-4 w-4" strokeWidth={1.5} />
            <span className="font-medium tracking-wide">{label}</span>
          </NavLink>
        ))}
      </div>

      <div className="mt-6 pt-6 border-t border-[#1A1A1A]">
        <p className="text-[10px] tracking-[0.2em] text-[#4A5568] uppercase px-3 mb-4">
          Supply Chain
        </p>
        <div className="space-y-1">
          {supplyChainItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 text-sm transition-all duration-300 group ${
                  isActive
                    ? "text-[#A68B5B] bg-[#A68B5B]/5 border-l-2 border-[#A68B5B] -ml-px"
                    : "text-[#718096] hover:text-white hover:bg-white/[0.02]"
                }`
              }
            >
              <Icon className="h-4 w-4" strokeWidth={1.5} />
              <span className="font-medium tracking-wide">{label}</span>
            </NavLink>
          ))}
        </div>
      </div>

      <div className="mt-6 pt-6 border-t border-[#1A1A1A]">
        <p className="text-[10px] tracking-[0.2em] text-[#4A5568] uppercase px-3 mb-4">
          System
        </p>
        <div className="space-y-1">
          {secondaryNavItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 text-sm transition-all duration-300 ${
                  isActive
                    ? "text-[#A68B5B] bg-[#A68B5B]/5 border-l-2 border-[#A68B5B] -ml-px"
                    : "text-[#718096] hover:text-white hover:bg-white/[0.02]"
                }`
              }
            >
              <Icon className="h-4 w-4" strokeWidth={1.5} />
              <span className="font-medium tracking-wide">{label}</span>
            </NavLink>
          ))}
        </div>
      </div>
    </nav>

    {/* User Profile */}
    <div className="p-4 border-t border-[#1A1A1A] shrink-0">
      <div className="flex items-center gap-3 p-3 hover:bg-white/[0.02] transition-colors cursor-pointer group">
        <div className="w-9 h-9 border border-[#3A3A3A] flex items-center justify-center text-white text-sm font-medium shrink-0">
          {user?.name?.charAt(0) || "U"}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-white truncate">
            {user?.name || "User"}
          </p>
          <p className="text-xs text-[#4A5568] truncate">{user?.email}</p>
        </div>
      </div>
      <button
        onClick={onLogout}
        className="flex items-center gap-2 w-full px-3 py-2 mt-2 text-xs tracking-[0.1em] text-[#4A5568] hover:text-[#A68B5B] transition-colors uppercase"
      >
        <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
        Sign Out
      </button>
    </div>
  </>
);

export function DashboardLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  // Close mobile menu when route changes
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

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
            <SidebarContent user={user} onLogout={handleLogout} />
          </div>
        </div>
      )}

      {/* Ultra-Slim Obsidian Sidebar (Desktop) */}
      <aside className="w-64 bg-[#0A0A0A] border-r border-[#1A1A1A] hidden lg:flex flex-col">
        <SidebarContent user={user} onLogout={handleLogout} />
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Header - Responsive */}
        <header className="h-16 bg-[#0A0A0A] border-b border-[#1A1A1A] flex items-center justify-between px-4 md:px-8">
          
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
              className="flex items-center gap-2 px-3 md:px-5 py-2 md:py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              <FolderKanban className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span className="hidden md:inline">New Project</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto bg-[#111111] p-4 md:p-8">
          <Breadcrumbs />
          <Outlet />
        </main>
      </div>
      <NetworkStatus />
    </div>
  );
}
