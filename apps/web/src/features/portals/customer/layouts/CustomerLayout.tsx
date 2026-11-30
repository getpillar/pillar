import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  Home,
  Clock,
  LifeBuoy,
  ShieldCheck,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useCustomerAuthStore } from "@/features/portals/customer/stores/customerAuth.store";

const navItems = [
  { icon: Home, label: "Dashboard", href: "/customer" },
  { icon: Clock, label: "Timeline", href: "/customer/timeline" },
  { icon: ShieldCheck, label: "Warranty", href: "/customer/warranty" },
  { icon: LifeBuoy, label: "Support", href: "/customer/support" },
];

export function CustomerLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { customer, logout } = useCustomerAuthStore();

  const handleLogout = () => {
    logout();
    navigate("/customer/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      {/* Top Navbar */}
      <header className="sticky top-0 z-50 flex h-16 w-full items-center justify-between border-b bg-white px-4 shadow-sm sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 shadow-inner">
            <Building2 className="h-5 w-5 text-white" />
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold leading-none tracking-tight text-slate-900 dark:text-white">
              Pillar
            </span>
            <span className="text-[10px] font-medium tracking-widest text-slate-500 uppercase">
              Customer Portal
            </span>
          </div>
        </div>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1">
          {navItems.map((item) => {
            const isActive = location.pathname === item.href;
            return (
              <Link
                key={item.href}
                to={item.href}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200",
                  isActive
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-50",
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {customer && (
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                {customer.firstName} {customer.lastName}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[150px]">
                {customer.email}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Log out"
            title="Log out"
            className="flex items-center justify-center rounded-full bg-slate-100 p-2 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-300"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <Outlet />
      </main>

      {/* Mobile Bottom Nav */}
      <div className="md:hidden fixed bottom-0 left-0 z-50 w-full border-t bg-white pb-safe dark:border-slate-800 dark:bg-slate-900 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
        <nav className="flex h-16 items-center justify-around px-2">
          {navItems.map((item) => {
            const isActive = location.pathname === item.href;
            return (
              <Link
                key={item.href}
                to={item.href}
                className={cn(
                  "flex w-full flex-col items-center justify-center gap-1 rounded-xl py-2 transition-colors",
                  isActive
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100",
                )}
              >
                <div
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full transition-all duration-300",
                    isActive ? "bg-blue-100 dark:bg-blue-900/50" : "",
                  )}
                >
                  <item.icon
                    className={cn("h-5 w-5", isActive && "fill-blue-100/50")}
                  />
                </div>
                <span className="text-[10px] font-medium">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
