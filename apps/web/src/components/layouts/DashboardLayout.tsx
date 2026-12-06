import { useState, useEffect } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { Menu, X, FolderKanban, Sparkles } from "lucide-react";
import { useAuthStore } from "@/features/auth";
import { authApi } from "@/lib/api";
import { NetworkStatus } from "@/components/ui/NetworkStatus";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { Breadcrumbs, TenantSwitcher } from "@/components/ui";
import { NotificationBell } from "@/features/notifications";
import {
  PillarAIChat,
  PillarAIChatLauncher,
  AIErrorBoundary,
  usePillarAIChatStore,
  usePillarAIServiceStatus,
} from "@/features/pillar-ai";

import { SidebarContent } from "./Sidebar";

export function DashboardLayout() {
  const { user, logout } = useAuthStore();
  const toggleChat = usePillarAIChatStore((state) => state.toggleChat);
  const aiStatus = usePillarAIServiceStatus();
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

  const handleLogout = async () => {
    try {
      await authApi.logout?.();
    } catch {
      // Proceed with local logout and cache purge even if server request fails
    }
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
          <div className="flex items-center gap-3 md:gap-4">
            {/* Hamburger Menu Toggle */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 -ml-2 text-[#718096] hover:text-white lg:hidden focus:outline-none"
            >
              <Menu className="h-6 w-6" strokeWidth={1.5} />
            </button>

            {/* Tenant Switcher */}
            <TenantSwitcher />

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

            <button
              onClick={() => toggleChat()}
              className="p-2 text-[#718096] hover:text-[#A68B5B] hover:bg-white/[0.02] rounded-lg transition-colors relative"
              title={`PillarAI Assistant (${aiStatus.statusLabel}) - Ctrl+Shift+A`}
              aria-label={`Toggle PillarAI Assistant (${aiStatus.statusLabel})`}
            >
              <Sparkles className="h-5 w-5" strokeWidth={1.5} />
              <span
                className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full transition-colors ${
                  aiStatus.isUnavailable
                    ? "bg-zinc-500"
                    : aiStatus.isDegraded
                      ? "bg-amber-500 animate-pulse"
                      : "bg-emerald-500"
                }`}
              />
            </button>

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
      <AIErrorBoundary compact={true}>
        <PillarAIChat />
        <PillarAIChatLauncher />
      </AIErrorBoundary>
    </div>
  );
}
