import { useState, useEffect } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  Building2,
  Settings,
  Shield,
  Users,
  Wallet,
  FolderOpen,
  Wrench,
  BarChart,
  HardHat,
  Globe,
  Search,
  ArrowRight,
  Menu,
  X,
  Sun,
  Moon,
} from "lucide-react";

const DOCS_NAV = [
  {
    category: "Core & Administration",
    icon: <Settings className="w-4 h-4" />,
    links: [
      { path: "/docs/core/authentication", label: "Authentication & Identity" },
      { path: "/docs/core/tenants", label: "Tenant Management" },
      { path: "/docs/core/settings", label: "Settings & Integration" },
      { path: "/docs/core/activity", label: "Audit & Activity Logs" },
      { path: "/docs/core/notifications", label: "Notifications & Inbox" },
    ],
  },
  {
    category: "Project Management",
    icon: <Building2 className="w-4 h-4" />,
    links: [
      { path: "/docs/projects/dashboard", label: "Projects Dashboard" },
      { path: "/docs/projects/tasks", label: "Tasks & Scheduling" },
      { path: "/docs/projects/directory", label: "Directory & Meetings" },
    ],
  },
  {
    category: "Field Operations",
    icon: <Wrench className="w-4 h-4" />,
    links: [
      { path: "/docs/field-ops/daily-reports", label: "Daily Reports" },
      { path: "/docs/field-ops/photos", label: "Photo Documentation" },
      { path: "/docs/field-ops/permits", label: "Permits" },
      { path: "/docs/field-ops/inspections", label: "Inspections & Quality" },
      { path: "/docs/field-ops/weather", label: "Weather & Calendar" },
      { path: "/docs/field-ops/utilities", label: "Utility Locates" },
    ],
  },
  {
    category: "Equipment & Inventory",
    icon: <HardHat className="w-4 h-4" />,
    links: [
      { path: "/docs/equipment/fleet", label: "Equipment & Fleet" },
      { path: "/docs/equipment/tools", label: "Tool Crib" },
      { path: "/docs/equipment/inventory", label: "Inventory & Materials" },
      { path: "/docs/equipment/logistics", label: "Site Logistics & Waste" },
    ],
  },
  {
    category: "Labor & Workforce",
    icon: <Users className="w-4 h-4" />,
    links: [
      { path: "/docs/labor/management", label: "Labor Management" },
      { path: "/docs/labor/subcontractors", label: "Subcontractors" },
    ],
  },
  {
    category: "Procurement & Portals",
    icon: <Globe className="w-4 h-4" />,
    links: [
      { path: "/docs/procurement/vendors", label: "Vendor Management" },
      { path: "/docs/procurement/purchase-orders", label: "Purchase Orders" },
      { path: "/docs/portals/external", label: "External Portals" },
    ],
  },
  {
    category: "Financial & ERP",
    icon: <Wallet className="w-4 h-4" />,
    links: [
      { path: "/docs/finance/budget", label: "Budgeting" },
      { path: "/docs/finance/expenses", label: "Expenses" },
      { path: "/docs/finance/change-orders", label: "Change Orders" },
      { path: "/docs/finance/retainage", label: "Retainage & Check Runs" },
      { path: "/docs/finance/per-diem", label: "Per Diem" },
    ],
  },
  {
    category: "Document Control",
    icon: <FolderOpen className="w-4 h-4" />,
    links: [
      { path: "/docs/documents/management", label: "Document Management" },
      { path: "/docs/documents/rfis", label: "RFIs" },
      { path: "/docs/documents/submittals", label: "Submittals" },
    ],
  },
  {
    category: "Safety & Compliance",
    icon: <Shield className="w-4 h-4" />,
    links: [
      { path: "/docs/safety/intelligence", label: "Safety Intelligence" },
      { path: "/docs/safety/compliance", label: "Compliance & COIs" },
      {
        path: "/docs/safety/certifications",
        label: "Worker Certs & Tool Box Talks",
      },
    ],
  },
  {
    category: "Engineering & Analytics",
    icon: <BarChart className="w-4 h-4" />,
    links: [
      { path: "/docs/engineering/bim", label: "BIM" },
      { path: "/docs/engineering/reports", label: "Reports & Analytics" },
    ],
  },
];

interface TocItem {
  id: string;
  text: string;
  level: number;
}

export function TableOfContents({ theme }: { theme: "light" | "dark" }) {
  const [headings, setHeadings] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const location = useLocation();

  useEffect(() => {
    // Wait slightly for markdown contents to render
    const timer = setTimeout(() => {
      const container = document.querySelector(".prose");
      if (!container) {
        setHeadings([]);
        return;
      }

      const headingElements = container.querySelectorAll("h2, h3");
      const items: TocItem[] = [];

      headingElements.forEach((el, index) => {
        let id = el.id;
        if (!id) {
          id = el.textContent
            ? el.textContent
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/(^-|-$)/g, "")
            : `heading-${index}`;
          el.id = id;
        }
        items.push({
          id,
          text: el.textContent || "",
          level: el.tagName === "H2" ? 2 : 3,
        });
      });

      setHeadings(items);

      // Setup intersection observer to track active section
      const observer = new IntersectionObserver(
        (entries) => {
          const visibleEntries = entries.filter(
            (entry) => entry.isIntersecting,
          );
          if (visibleEntries.length > 0) {
            setActiveId(visibleEntries[0].target.id);
          }
        },
        { rootMargin: "-80px 0px -70% 0px", threshold: 0.1 },
      );

      headingElements.forEach((el) => observer.observe(el));

      return () => {
        observer.disconnect();
      };
    }, 100);

    return () => clearTimeout(timer);
  }, [location.pathname]);

  if (headings.length === 0) return null;

  return (
    <div
      className={`space-y-3.5 pl-4 border-l transition-colors duration-200 ${
        theme === "dark" ? "border-slate-800" : "border-slate-100"
      }`}
    >
      <h4
        className={`text-xs font-semibold uppercase tracking-wider transition-colors duration-200 ${
          theme === "dark" ? "text-slate-200" : "text-slate-900"
        }`}
      >
        On this page
      </h4>
      <nav className="space-y-2">
        {headings.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            onClick={(e) => {
              e.preventDefault();
              const target = document.getElementById(item.id);
              if (target) {
                const headerOffset = 80;
                const elementPosition = target.getBoundingClientRect().top;
                const offsetPosition =
                  elementPosition + window.pageYOffset - headerOffset;

                window.scrollTo({
                  top: offsetPosition,
                  behavior: "smooth",
                });
              }
              setActiveId(item.id);
              window.history.pushState(null, "", `#${item.id}`);
            }}
            className={`block text-xs transition-colors duration-150 leading-relaxed ${
              item.level === 3
                ? "pl-3 text-slate-500"
                : "text-slate-400 font-medium"
            } ${
              activeId === item.id
                ? theme === "dark"
                  ? "!text-emerald-400 font-semibold"
                  : "!text-emerald-600 font-semibold"
                : theme === "dark"
                  ? "text-slate-500 hover:text-slate-200"
                  : "text-slate-500 hover:text-slate-900"
            }`}
          >
            {item.text}
          </a>
        ))}
      </nav>
    </div>
  );
}

export function DocsLayout() {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("docs-theme");
    return saved === "light" || saved === "dark" ? saved : "dark"; // Default is dark theme
  });

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      localStorage.setItem("docs-theme", next);
      return next;
    });
  };

  // Close mobile navigation drawer when location changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div
      className={`min-h-screen transition-colors duration-250 flex flex-col font-sans selection:bg-emerald-500/20 ${
        theme === "dark"
          ? "bg-[#0A0A0B] text-slate-200 selection:text-emerald-300"
          : "bg-slate-50 text-slate-800 selection:text-emerald-900"
      }`}
    >
      {/* Sticky Header */}
      <header
        className={`h-16 border-b transition-colors duration-250 sticky top-0 z-50 flex items-center justify-between px-6 ${
          theme === "dark"
            ? "bg-[#0A0A0B]/95 border-slate-800/80"
            : "bg-white/95 border-slate-200/80"
        }`}
      >
        <div className="flex items-center gap-6">
          <Link to="/docs" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center transition-transform duration-300 group-hover:scale-105 shadow-sm shadow-emerald-500/10">
              <Building2 className="w-4 h-4 text-white" />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`font-semibold tracking-tight text-lg transition-colors ${
                  theme === "dark" ? "text-white" : "text-slate-900"
                }`}
              >
                Pillar
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-xs font-semibold tracking-wide border transition-colors ${
                  theme === "dark"
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                    : "bg-emerald-50 text-emerald-700 border-emerald-100"
                }`}
              >
                Docs
              </span>
            </div>
          </Link>

          {/* Search Bar Mockup */}
          <div className="hidden md:flex relative items-center">
            <button
              className={`flex items-center gap-2 px-3 py-1.5 border rounded-lg transition-all duration-150 w-72 text-sm text-left shadow-sm ${
                theme === "dark"
                  ? "bg-slate-900/40 border-slate-800/80 text-slate-500 hover:bg-slate-900 hover:border-slate-700 hover:text-slate-400"
                  : "bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100 hover:border-slate-300 hover:text-slate-500"
              }`}
            >
              <Search className="w-4 h-4 text-slate-400" />
              <span>Search documentation...</span>
              <kbd
                className={`ml-auto border px-1.5 py-0.5 rounded text-[10px] shadow-sm font-sans font-medium transition-colors ${
                  theme === "dark"
                    ? "bg-slate-900 border-slate-800 text-slate-600"
                    : "bg-white border-slate-200 text-slate-400"
                }`}
              >
                Ctrl K
              </kbd>
            </button>
          </div>
        </div>

        {/* Right Nav */}
        <div className="flex items-center gap-4">
          <Link
            to="/dashboard"
            className={`hidden sm:inline-flex items-center gap-1 text-sm font-medium transition-colors ${
              theme === "dark"
                ? "text-slate-400 hover:text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>Platform Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <div
            className={`h-4 w-px hidden sm:block ${theme === "dark" ? "bg-slate-800" : "bg-slate-200"}`}
          ></div>
          <Link
            to="/"
            className={`text-sm font-medium transition-colors ${
              theme === "dark"
                ? "text-slate-400 hover:text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Home
          </Link>

          {/* Theme switcher button */}
          <button
            onClick={toggleTheme}
            className={`p-2 rounded-lg transition-colors ${
              theme === "dark"
                ? "text-slate-400 hover:text-white hover:bg-slate-900"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          {/* Mobile menu trigger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className={`md:hidden p-2 rounded-lg transition-colors ${
              theme === "dark"
                ? "text-slate-400 hover:text-white hover:bg-slate-900"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex flex-1 relative">
        {/* Left Sidebar (Desktop) */}
        <aside
          className={`w-72 border-r hidden md:block overflow-y-auto h-[calc(100vh-4rem)] sticky top-16 custom-scrollbar transition-colors duration-250 ${
            theme === "dark"
              ? "bg-[#0A0A0B] border-slate-800/80"
              : "bg-white border-slate-200/80"
          }`}
        >
          <div className="p-6 space-y-7">
            {DOCS_NAV.map((section, i) => (
              <div key={i} className="space-y-1.5">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider flex items-center gap-2 pb-1 border-b transition-colors ${
                    theme === "dark"
                      ? "text-slate-300 border-slate-800/80"
                      : "text-slate-800 border-slate-100"
                  }`}
                >
                  <span
                    className={
                      theme === "dark" ? "text-slate-500" : "text-slate-400"
                    }
                  >
                    {section.icon}
                  </span>
                  <span>{section.category}</span>
                </h3>
                <ul className="space-y-0.5">
                  {section.links.map((link) => {
                    const isActive = location.pathname === link.path;
                    return (
                      <li key={link.path}>
                        <Link
                          to={link.path}
                          className={`block px-3 py-1.5 rounded-lg text-sm transition-all duration-150 ${
                            isActive
                              ? theme === "dark"
                                ? "bg-emerald-500/10 text-emerald-400 font-semibold border-l-2 border-emerald-500 pl-4 rounded-l-none"
                                : "bg-emerald-50 text-emerald-700 font-semibold border-l-2 border-emerald-500 pl-4 rounded-l-none"
                              : theme === "dark"
                                ? "text-slate-400 hover:text-white hover:bg-slate-900/40 pl-3 border-l border-transparent"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 pl-3 border-l border-transparent"
                          }`}
                        >
                          {link.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 md:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/20 backdrop-blur-sm transition-opacity duration-300"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside
              className={`fixed inset-y-0 left-0 w-72 border-r overflow-y-auto p-6 flex flex-col z-50 transition-colors ${
                theme === "dark"
                  ? "bg-[#0A0A0B] border-slate-800"
                  : "bg-white border-slate-200"
              }`}
            >
              <div
                className={`flex items-center justify-between pb-6 border-b ${
                  theme === "dark" ? "border-slate-800" : "border-slate-100"
                }`}
              >
                <Link
                  to="/docs"
                  className={`flex items-center gap-2.5 font-bold ${
                    theme === "dark" ? "text-white" : "text-slate-900"
                  }`}
                >
                  <Building2 className="w-5 h-5 text-emerald-600" />
                  <span>Pillar Docs</span>
                </Link>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className={`p-1 rounded-lg transition-colors ${
                    theme === "dark"
                      ? "hover:bg-slate-900 text-slate-400 hover:text-white"
                      : "hover:bg-slate-100 text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 py-6 overflow-y-auto space-y-7 custom-scrollbar">
                {DOCS_NAV.map((section, i) => (
                  <div key={i} className="space-y-1.5">
                    <h3
                      className={`text-xs font-bold uppercase tracking-wider flex items-center gap-2 pb-1 border-b ${
                        theme === "dark"
                          ? "text-slate-300 border-slate-800/80"
                          : "text-slate-800 border-slate-100"
                      }`}
                    >
                      <span
                        className={
                          theme === "dark" ? "text-slate-500" : "text-slate-400"
                        }
                      >
                        {section.icon}
                      </span>
                      <span>{section.category}</span>
                    </h3>
                    <ul className="space-y-0.5">
                      {section.links.map((link) => {
                        const isActive = location.pathname === link.path;
                        return (
                          <li key={link.path}>
                            <Link
                              to={link.path}
                              className={`block px-3 py-1.5 rounded-lg text-sm transition-all duration-155 ${
                                isActive
                                  ? theme === "dark"
                                    ? "bg-emerald-500/10 text-emerald-400 font-semibold border-l-2 border-emerald-500 pl-4 rounded-l-none"
                                    : "bg-emerald-50 text-emerald-700 font-semibold border-l-2 border-emerald-500 pl-4 rounded-l-none"
                                  : theme === "dark"
                                    ? "text-slate-400 hover:text-white hover:bg-slate-900/40 pl-3 border-l border-transparent"
                                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 pl-3 border-l border-transparent"
                              }`}
                            >
                              {link.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <main
          className={`flex-1 min-w-0 overflow-y-auto h-[calc(100vh-4rem)] custom-scrollbar transition-colors duration-250 ${
            theme === "dark" ? "bg-[#09090A]" : "bg-white"
          }`}
        >
          <div className="max-w-7xl mx-auto py-12 px-6 lg:px-12 flex gap-12">
            {/* Document Article */}
            <article className="flex-1 min-w-0">
              <Outlet context={{ theme }} />
            </article>

            {/* Table of Contents (Right Sidebar) */}
            <aside className="w-64 shrink-0 hidden xl:block sticky top-6 self-start max-h-[calc(100vh-8rem)] overflow-y-auto pr-2 custom-scrollbar">
              <TableOfContents theme={theme} />
            </aside>
          </div>
        </main>
      </div>
    </div>
  );
}
