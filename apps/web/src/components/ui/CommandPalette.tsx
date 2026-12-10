import { useState, useEffect, useMemo } from "react";
import { Command } from "cmdk";
import {
  Search,
  Loader2,
  FolderKanban,
  CheckSquare,
  User as UserIcon,
  HelpCircle,
  FileCheck,
  FileText,
  FileEdit,
  ShoppingCart,
  Store,
  Briefcase,
  Wrench,
  CalendarDays,
  X,
  ExternalLink,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { searchApi } from "@/lib/api/search.api";
import type { SearchEntityType, SearchResultDTO } from "@pillar/shared";

interface FilterTab {
  id: SearchEntityType | "all";
  label: string;
}

const FILTER_TABS: FilterTab[] = [
  { id: "all", label: "All" },
  { id: "project", label: "Projects" },
  { id: "task", label: "Tasks" },
  { id: "rfi", label: "RFIs" },
  { id: "submittal", label: "Submittals" },
  { id: "change_order", label: "Change Orders" },
  { id: "purchase_order", label: "POs" },
  { id: "document", label: "Docs" },
  { id: "vendor", label: "Vendors" },
  { id: "subcontractor", label: "Subcontractors" },
  { id: "equipment", label: "Equipment" },
  { id: "daily_report", label: "Daily Logs" },
  { id: "user", label: "Team" },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<SearchEntityType | "all">(
    "all",
  );
  const navigate = useNavigate();

  // Debounce the query for the API
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  // Toggle the menu when ⌘K is pressed
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["global-search", debouncedQuery, activeFilter],
    queryFn: () =>
      searchApi.globalSearch(debouncedQuery, {
        type: activeFilter === "all" ? undefined : activeFilter,
        limit: 10,
      }),
    enabled: debouncedQuery.trim().length > 0,
  });

  const results = data?.data?.data?.results;
  const totalResults = data?.data?.data?.total || 0;

  const handleSelect = (href: string) => {
    setOpen(false);
    setQuery("");
    setActiveFilter("all");
    navigate(href);
  };

  const getIcon = (type: SearchEntityType) => {
    switch (type) {
      case "project":
        return (
          <FolderKanban className="h-4 w-4 mr-3 text-[#A68B5B] shrink-0" />
        );
      case "task":
        return <CheckSquare className="h-4 w-4 mr-3 text-sky-400 shrink-0" />;
      case "rfi":
        return <HelpCircle className="h-4 w-4 mr-3 text-amber-400 shrink-0" />;
      case "submittal":
        return <FileCheck className="h-4 w-4 mr-3 text-purple-400 shrink-0" />;
      case "change_order":
        return <FileEdit className="h-4 w-4 mr-3 text-orange-400 shrink-0" />;
      case "purchase_order":
        return (
          <ShoppingCart className="h-4 w-4 mr-3 text-emerald-400 shrink-0" />
        );
      case "document":
        return <FileText className="h-4 w-4 mr-3 text-blue-400 shrink-0" />;
      case "vendor":
        return <Store className="h-4 w-4 mr-3 text-teal-400 shrink-0" />;
      case "subcontractor":
        return <Briefcase className="h-4 w-4 mr-3 text-cyan-400 shrink-0" />;
      case "equipment":
        return <Wrench className="h-4 w-4 mr-3 text-yellow-400 shrink-0" />;
      case "daily_report":
        return <CalendarDays className="h-4 w-4 mr-3 text-rose-400 shrink-0" />;
      case "user":
        return <UserIcon className="h-4 w-4 mr-3 text-zinc-400 shrink-0" />;
      default:
        return <Search className="h-4 w-4 mr-3 text-[#718096] shrink-0" />;
    }
  };

  const renderGroup = (
    heading: string,
    items?: SearchResultDTO[],
    iconType?: SearchEntityType,
  ) => {
    if (!items || items.length === 0) return null;

    return (
      <Command.Group
        heading={
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#A0AEC0] px-2 py-2 tracking-wider uppercase border-b border-[#1A1A1A]">
            <span>{heading}</span>
            <span className="text-[10px] text-[#718096] font-mono font-normal">
              {items.length} {items.length === 1 ? "result" : "results"}
            </span>
          </div>
        }
        className="mb-3"
      >
        {items.map((item) => (
          <Command.Item
            key={`${item.type}-${item.id}`}
            value={`${item.title} ${item.subtitle || ""} ${item.badge || ""}`}
            onSelect={() => handleSelect(item.href)}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm text-white hover:bg-white/[0.04] aria-selected:bg-[#1A1A1A] aria-selected:text-[#A68B5B] cursor-pointer transition-colors group"
          >
            <div className="flex items-center min-w-0 flex-1 mr-3">
              {getIcon(iconType || item.type)}
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-medium text-white group-aria-selected:text-[#A68B5B] truncate">
                  {item.title}
                </span>
                {item.subtitle && (
                  <span className="text-xs text-[#718096] truncate">
                    {item.subtitle}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {item.badge && (
                <span className="text-[10px] tracking-wider uppercase px-2 py-0.5 rounded bg-[#161616] border border-[#262626] text-[#A0AEC0]">
                  {item.badge}
                </span>
              )}
              <ExternalLink className="h-3.5 w-3.5 text-[#4A5568] opacity-0 group-hover:opacity-100 group-aria-selected:opacity-100 transition-opacity" />
            </div>
          </Command.Item>
        ))}
      </Command.Group>
    );
  };

  const hasAnyResults = useMemo(() => {
    if (!results) return false;
    return (
      (results.projects?.length ?? 0) > 0 ||
      (results.tasks?.length ?? 0) > 0 ||
      (results.rfis?.length ?? 0) > 0 ||
      (results.submittals?.length ?? 0) > 0 ||
      (results.changeOrders?.length ?? 0) > 0 ||
      (results.purchaseOrders?.length ?? 0) > 0 ||
      (results.documents?.length ?? 0) > 0 ||
      (results.vendors?.length ?? 0) > 0 ||
      (results.subcontractors?.length ?? 0) > 0 ||
      (results.equipment?.length ?? 0) > 0 ||
      (results.dailyReports?.length ?? 0) > 0 ||
      (results.users?.length ?? 0) > 0
    );
  }, [results]);

  return (
    <>
      {/* Top Navbar Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open global command search"
        className="w-full flex items-center justify-between h-9 px-3 bg-[#111111] hover:bg-[#161616] border border-[#1A1A1A] hover:border-[#2A2A2A] text-[#94A3B8] text-xs transition-colors rounded-lg shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
      >
        <div className="flex items-center gap-2">
          <Search className="h-3.5 w-3.5 text-[#A68B5B]" aria-hidden="true" />
          <span>Quick search projects, RFIs, tasks, POs, docs...</span>
        </div>
        <kbd className="hidden sm:inline-flex h-4 items-center gap-0.5 bg-[#1A1A1A] border border-[#2A2A2A] px-1.5 font-mono text-[9px] font-medium text-[#94A3B8] rounded">
          <span className="text-[10px]">⌘</span>K
        </kbd>
      </button>

      {/* Modal Dialog */}
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Pillar Global Command Search"
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center pt-[8vh] px-4 animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <div className="w-full max-w-3xl bg-[#0A0A0A] border border-[#1A1A1A] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
          {/* Search Header Input */}
          <div className="flex items-center px-4 border-b border-[#1A1A1A] bg-[#0E0E0E]">
            <Search className="h-5 w-5 text-[#A68B5B] shrink-0" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              autoFocus
              aria-label="Global search"
              className="flex-1 h-14 bg-transparent border-none outline-none px-4 text-white placeholder-[#94A3B8] text-base"
              placeholder="Search across all projects, RFIs, submittals, equipment, POs, docs, vendors..."
            />
            {isLoading && (
              <Loader2
                className="h-5 w-5 text-[#A68B5B] animate-spin shrink-0 mr-2"
                aria-hidden="true"
              />
            )}
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="p-1 rounded text-[#94A3B8] hover:text-white hover:bg-white/[0.05] transition-colors mr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
                title="Clear input"
                aria-label="Clear search query"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close command search"
              className="px-2 py-1 bg-[#1A1A1A] border border-[#2A2A2A] text-[#94A3B8] hover:text-white text-[10px] tracking-wider uppercase font-mono rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
            >
              ESC
            </button>
          </div>

          {/* Filter Pills Toolbar */}
          <div className="flex items-center gap-1.5 px-4 py-2 border-b border-[#1A1A1A] bg-[#0A0A0A] overflow-x-auto scrollbar-none">
            {FILTER_TABS.map((tab) => {
              const isActive = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-all ${
                    isActive
                      ? "bg-[#A68B5B] text-black font-semibold shadow-sm"
                      : "bg-[#111111] text-[#718096] hover:text-white hover:bg-[#1A1A1A] border border-[#1A1A1A]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Results List */}
          <Command.List className="flex-1 overflow-y-auto p-3 space-y-2 scrollbar-thin scrollbar-thumb-[#1A1A1A]">
            <Command.Empty className="py-14 text-center">
              {debouncedQuery.trim().length > 0 && !isLoading ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-white">
                    No results found
                  </p>
                  <p className="text-xs text-[#718096]">
                    No records matched &quot;{debouncedQuery}&quot;{" "}
                    {activeFilter !== "all"
                      ? `in category ${activeFilter}`
                      : ""}
                    .
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-[#A0AEC0]">
                    Type a keyword to begin searching
                  </p>
                  <p className="text-xs text-[#718096]">
                    Search by name, document number (e.g. RFI-001, PO-102),
                    trade, serial #, or tag.
                  </p>
                </div>
              )}
            </Command.Empty>

            {hasAnyResults && (
              <>
                {renderGroup("Projects", results?.projects, "project")}
                {renderGroup("Tasks & WBS", results?.tasks, "task")}
                {renderGroup(
                  "Requests for Information (RFIs)",
                  results?.rfis,
                  "rfi",
                )}
                {renderGroup(
                  "Submittals & Approvals",
                  results?.submittals,
                  "submittal",
                )}
                {renderGroup(
                  "Change Orders",
                  results?.changeOrders,
                  "change_order",
                )}
                {renderGroup(
                  "Purchase Orders",
                  results?.purchaseOrders,
                  "purchase_order",
                )}
                {renderGroup(
                  "Documents & Plans",
                  results?.documents,
                  "document",
                )}
                {renderGroup(
                  "Material Vendors & Suppliers",
                  results?.vendors,
                  "vendor",
                )}
                {renderGroup(
                  "Subcontractors & Trades",
                  results?.subcontractors,
                  "subcontractor",
                )}
                {renderGroup(
                  "Equipment & Machinery",
                  results?.equipment,
                  "equipment",
                )}
                {renderGroup(
                  "Daily Field Reports",
                  results?.dailyReports,
                  "daily_report",
                )}
                {renderGroup("Team Members & Users", results?.users, "user")}
              </>
            )}
          </Command.List>

          {/* Footer Guide */}
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#1A1A1A] bg-[#0E0E0E] text-[11px] text-[#718096]">
            <div className="flex items-center gap-4">
              <span>
                <kbd className="px-1 py-0.5 bg-[#1A1A1A] rounded font-mono text-[10px] text-[#A0AEC0] mr-1">
                  ↑↓
                </kbd>
                Navigate
              </span>
              <span>
                <kbd className="px-1 py-0.5 bg-[#1A1A1A] rounded font-mono text-[10px] text-[#A0AEC0] mr-1">
                  ↵
                </kbd>
                Select
              </span>
              <span>
                <kbd className="px-1 py-0.5 bg-[#1A1A1A] rounded font-mono text-[10px] text-[#A0AEC0] mr-1">
                  ESC
                </kbd>
                Close
              </span>
            </div>

            {totalResults > 0 && (
              <span className="text-[#A68B5B] font-medium font-mono">
                {totalResults}{" "}
                {totalResults === 1 ? "match found" : "matches found"}
              </span>
            )}
          </div>
        </div>
      </Command.Dialog>
    </>
  );
}
