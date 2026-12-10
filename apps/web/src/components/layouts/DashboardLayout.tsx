import { useState, useEffect, useCallback } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { Menu, X, FolderKanban, Sparkles } from "lucide-react";
import { useAuthStore } from "@/features/auth";
import { authApi } from "@/lib/api";
import { NetworkStatus } from "@/components/ui/NetworkStatus";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { Breadcrumbs, TenantSwitcher } from "@/components/ui";
import { NotificationBell } from "@/features/notifications";
import { useAccessibleDialog } from "@/lib/a11y/useAccessibleDialog";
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

  const closeMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  const mobileDrawerRef = useAccessibleDialog({
    isOpen: isMobileMenuOpen,
    onClose: closeMobileMenu,
  });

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
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:px-4 focus:py-2 focus:rounded focus:bg-[#A68B5B] focus:text-[#0A0A0A] focus:font-semibold focus:text-xs focus:uppercase focus:tracking-wider"
      >
        Skip to main content
      </a>

      {/* Mobile & Tablet Drawer Navigation */}
      {isMobileMenuOpen && (
        <div
          ref={mobileDrawerRef}
          id="mobile-navigation-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          tabIndex={-1}
          className="fixed inset-0 z-50 flex lg:hidden focus:outline-none"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 transition-opacity"
            aria-hidden="true"
            onClick={closeMobileMenu}
          />

          {/* Drawer */}
          <div className="relative flex w-64 flex-col bg-[#0A0A0A] border-r border-[#1A1A1A] animate-in slide-in-from-left duration-300">
            <div className="absolute top-0 right-0 -mr-12 pt-4">
              <button
                type="button"
                aria-label="Close navigation menu"
                className="ml-1 flex h-10 w-10 items-center justify-center rounded-md text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
                onClick={closeMobileMenu}
              >
                <X className="h-6 w-6 text-white" aria-hidden="true" />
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
        aria-label="Workspace sidebar"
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
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-navigation-drawer"
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 -ml-2 text-[#94A3B8] hover:text-white lg:hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
            >
              <Menu className="h-6 w-6" strokeWidth={1.5} aria-hidden="true" />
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
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 overflow-auto bg-[#111111] p-6 md:p-8 focus:outline-none"
        >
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
