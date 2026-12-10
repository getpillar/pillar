import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Plus,
  Search,
  BookOpen,
  DollarSign,
  TrendingUp,
  TrendingDown,
  RotateCcw,
  Building2,
  Layers,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useLedger } from "@/features/finance/hooks/useLedger";
import { RecordLedgerEntryModal } from "@/features/finance/components/RecordLedgerEntryModal";
import { formatCurrency, type LedgerSourceCategory } from "@pillar/shared";

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

export function LedgerPage() {
  const {
    routeProjectId,
    activeProjectId,
    selectedProjectId,
    setSelectedProjectId,
    projects,
    isLoadingProjects,

    records,
    totalCount,
    balance,
    totalCredits,
    totalDebits,
    currency,
    hasMixedCurrencies,
    totalsByCurrency,
    isLoading,
    isFetching,

    search,
    setSearch,
    entryType,
    setEntryType,
    sourceCategory,
    setSourceCategory,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    resetFilters,

    page,
    setPage,
    pageSize,
    totalPages,

    isRecordModalOpen,
    setIsRecordModalOpen,
    createEntryMutation,
    handleExportCsv,
    isExporting,
  } = useLedger();

  const isFiltersActive = useMemo(() => {
    return Boolean(
      search ||
      entryType !== "ALL" ||
      sourceCategory !== "ALL" ||
      startDate ||
      endDate,
    );
  }, [search, entryType, sourceCategory, startDate, endDate]);

  const activeProject = useMemo(() => {
    return projects.find(
      (p: { id: string; name: string }) => p.id === activeProjectId,
    );
  }, [projects, activeProjectId]);

  const displayCurrency = currency && currency !== "MIXED" ? currency : "USD";
  const isBalanceNegative = balance !== null && balance < 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Breadcrumb when in project context */}
      {routeProjectId && (
        <Link
          to={`/projects/${routeProjectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Project Overview
        </Link>
      )}

      {/* Page Header */}
      <PageHeader
        label="Finance & Accounting"
        title="Financial General Ledger"
        description="Immutable audit trail of all project cash flows, payments, purchase orders, expenses, and journal adjustments."
        actions={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isExporting || !activeProjectId || records.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#E2E8F0] bg-[#111111] hover:bg-[#1A1A1A] border border-[#1A1A1A] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="h-4 w-4 text-[#A68B5B]" />
              {isExporting ? "Exporting..." : "Export CSV"}
            </button>
            <button
              type="button"
              onClick={() => setIsRecordModalOpen(true)}
              disabled={!activeProjectId}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-black bg-[#A68B5B] hover:bg-[#b89d6c] rounded-lg shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="h-4 w-4" />
              Record Entry
            </button>
          </div>
        }
      />

      {/* Project Selector (when accessing globally or switching projects) */}
      {!routeProjectId && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#A68B5B]/10 border border-[#A68B5B]/20 flex items-center justify-center text-[#A68B5B]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#718096] uppercase tracking-wider">
                Select Project
              </p>
              <p className="text-sm text-white font-medium">
                {activeProject?.name || "Choose a project to inspect ledger"}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-72">
            <select
              aria-label="Select project"
              value={selectedProjectId || activeProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={isLoadingProjects}
              className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B] transition-colors"
            >
              {projects.map(
                (proj: { id: string; name: string; status: string }) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.name} ({proj.status})
                  </option>
                ),
              )}
            </select>
          </div>
        </div>
      )}

      {/* Financial KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Running Balance Card */}
        <div className="relative overflow-hidden rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
              Net Running Balance
            </span>
            <div
              className={`p-2 rounded-lg ${
                !isBalanceNegative
                  ? "bg-[#A68B5B]/10 text-[#A68B5B]"
                  : "bg-rose-950/30 text-rose-400"
              }`}
            >
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <div className="space-y-1">
            <h3
              className={`text-2xl font-bold tracking-tight ${
                !isBalanceNegative ? "text-white" : "text-rose-400"
              }`}
            >
              {hasMixedCurrencies || balance === null
                ? "Mixed Currencies"
                : formatCurrency(balance, displayCurrency)}
            </h3>
            <p className="text-xs text-[#718096]">
              {hasMixedCurrencies || balance === null
                ? "Segregated per currency below"
                : !isBalanceNegative
                  ? "Net Positive Inflows"
                  : "Net Cost Deficit"}
            </p>
          </div>
        </div>

        {/* Total Credits Card */}
        <div className="relative overflow-hidden rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
              Total Inflows / Credits
            </span>
            <div className="p-2 rounded-lg bg-emerald-950/30 text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="space-y-1">
            <h3 className="text-2xl font-bold text-emerald-400 tracking-tight">
              {hasMixedCurrencies || totalCredits === null
                ? "Mixed"
                : `+${formatCurrency(totalCredits, displayCurrency)}`}
            </h3>
            <p className="text-xs text-[#718096]">
              Budget additions & cash receipts
            </p>
          </div>
        </div>

        {/* Total Debits Card */}
        <div className="relative overflow-hidden rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
              Total Outflows / Debits
            </span>
            <div className="p-2 rounded-lg bg-rose-950/30 text-rose-400">
              <TrendingDown className="h-4 w-4" />
            </div>
          </div>
          <div className="space-y-1">
            <h3 className="text-2xl font-bold text-rose-400 tracking-tight">
              {hasMixedCurrencies || totalDebits === null
                ? "Mixed"
                : `-${formatCurrency(totalDebits, displayCurrency)}`}
            </h3>
            <p className="text-xs text-[#718096]">
              Expenses, pay apps & check runs
            </p>
          </div>
        </div>

        {/* Total Records Card */}
        <div className="relative overflow-hidden rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
              Ledger Transactions
            </span>
            <div className="p-2 rounded-lg bg-blue-950/30 text-blue-400">
              <Layers className="h-4 w-4" />
            </div>
          </div>
          <div className="space-y-1">
            <h3 className="text-2xl font-bold text-white tracking-tight">
              {totalCount.toLocaleString()}
            </h3>
            <p className="text-xs text-[#718096]">
              Immutable audit entries recorded
            </p>
          </div>
        </div>
      </div>

      {/* Per-currency segregated totals when ledger spans multiple currencies */}
      {hasMixedCurrencies && totalsByCurrency.length > 0 && (
        <div className="rounded-xl border border-[#A68B5B]/30 bg-[#0A0A0A] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#A68B5B]">
              Segregated Totals by Currency (Mixed-Currency Ledger)
            </p>
            <span className="text-xs text-[#718096]">
              Amounts are grouped by ISO currency without cross-currency summing
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {totalsByCurrency.map((item) => (
              <div
                key={item.currency}
                className="rounded-lg border border-[#1A1A1A] bg-[#111111] p-3 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    {item.currency}
                  </span>
                  <span className="text-sm font-mono font-semibold text-white">
                    {formatCurrency(item.balance, item.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-emerald-400">
                    +{formatCurrency(item.totalCredits, item.currency)}
                  </span>
                  <span className="text-rose-400">
                    -{formatCurrency(item.totalDebits, item.currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter and Search Toolbar */}
      <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-4 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Search ledger entries"
              placeholder="Search description, reference ID, or user..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-sm text-white placeholder-[#94A3B8] focus:outline-none focus:border-[#A68B5B] transition-colors"
            />
          </div>

          {/* Type Toggle */}
          <div className="flex items-center bg-[#111111] border border-[#1A1A1A] rounded-lg p-1">
            <button
              type="button"
              onClick={() => setEntryType("ALL")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                entryType === "ALL"
                  ? "bg-[#1A1A1A] text-white shadow-sm"
                  : "text-[#718096] hover:text-white"
              }`}
            >
              All Types
            </button>
            <button
              type="button"
              onClick={() => setEntryType("CREDIT")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                entryType === "CREDIT"
                  ? "bg-emerald-950/40 text-emerald-400 border border-emerald-800/40"
                  : "text-[#718096] hover:text-emerald-400"
              }`}
            >
              Credits (+)
            </button>
            <button
              type="button"
              onClick={() => setEntryType("DEBIT")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                entryType === "DEBIT"
                  ? "bg-rose-950/40 text-rose-400 border border-rose-800/40"
                  : "text-[#718096] hover:text-rose-400"
              }`}
            >
              Debits (-)
            </button>
          </div>

          {/* Category Dropdown */}
          <div className="w-full sm:w-56">
            <select
              aria-label="Filter by ledger category"
              value={sourceCategory}
              onChange={(e) =>
                setSourceCategory(
                  e.target.value as LedgerSourceCategory | "ALL",
                )
              }
              className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B] transition-colors"
            >
              <option value="ALL">All Categories</option>
              <option value="EXPENSE">Expenses</option>
              <option value="PAYMENT_APPLICATION">Payment Applications</option>
              <option value="PURCHASE_ORDER">Purchase Orders</option>
              <option value="CHECK_RUN">Check Runs</option>
              <option value="CHANGE_ORDER">Change Orders</option>
              <option value="RETAINAGE">Retainage Releases</option>
              <option value="MANUAL_ADJUSTMENT">Manual Adjustments</option>
            </select>
          </div>

          {/* Date Pickers */}
          <div className="flex items-center gap-2">
            <div className="relative">
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-xs text-white focus:outline-none focus:border-[#A68B5B] transition-colors"
                title="Start Date"
              />
            </div>
            <span className="text-[#94A3B8] text-xs">to</span>
            <div className="relative">
              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-xs text-white focus:outline-none focus:border-[#A68B5B] transition-colors"
                title="End Date"
              />
            </div>
          </div>

          {/* Reset Filters */}
          {isFiltersActive && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#718096] hover:text-white bg-[#111111] hover:bg-[#1A1A1A] border border-[#1A1A1A] rounded-lg transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Ledger Table */}
      <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] overflow-hidden shadow-sm">
        {isLoading ? (
          <TableSkeleton rows={8} columns={6} />
        ) : records.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-8 w-8 text-[#A68B5B]" />}
            title="No Financial Transactions Found"
            description={
              isFiltersActive
                ? "No ledger records match the selected filters. Try broadening your search or resetting filters."
                : "No transactions have been recorded in this project ledger yet. Record a manual adjustment or process expenses and check runs."
            }
            action={
              isFiltersActive ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#111111] hover:bg-[#1A1A1A] border border-[#1A1A1A] rounded-lg transition-colors"
                >
                  <RotateCcw className="h-4 w-4" />
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsRecordModalOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-black bg-[#A68B5B] hover:bg-[#b89d6c] rounded-lg transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  Record First Entry
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-[#CBD5E0]">
              <thead className="border-b border-[#1A1A1A] bg-[#111111] text-[10px] uppercase tracking-wider text-[#718096] font-semibold">
                <tr>
                  <th scope="col" className="py-3.5 px-4">
                    Date & Time
                  </th>
                  <th scope="col" className="py-3.5 px-4">
                    Type
                  </th>
                  <th scope="col" className="py-3.5 px-4">
                    Category
                  </th>
                  <th scope="col" className="py-3.5 px-4">
                    Description & Reference
                  </th>
                  <th scope="col" className="py-3.5 px-4">
                    Recorded By
                  </th>
                  <th scope="col" className="py-3.5 px-4 text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1A1A]/60">
                {records.map((record) => {
                  const isCredit = record.entryType === "CREDIT";
                  return (
                    <tr
                      key={record.id}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      {/* Date */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[#718096]">
                        {formatDate(record.recordedAt)}
                      </td>

                      {/* Entry Type */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            isCredit
                              ? "bg-emerald-950/30 text-emerald-400 border border-emerald-800/30"
                              : "bg-rose-950/30 text-rose-400 border border-rose-800/30"
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownRight className="h-3 w-3" />
                          ) : (
                            <ArrowUpRight className="h-3 w-3" />
                          )}
                          {record.entryType}
                        </span>
                      </td>

                      {/* Source Category */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#111111] border border-[#1A1A1A] text-[#A0AEC0]">
                          {record.sourceCategory.replace(/_/g, " ")}
                        </span>
                      </td>

                      {/* Description & Reference */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <p className="font-medium text-white text-sm">
                            {record.description}
                          </p>
                          {record.sourceId && (
                            <p className="text-xs text-[#718096] font-mono">
                              Ref: {record.sourceId}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Recorded By */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[#718096]">
                        {record.recordedBy || "System Automation"}
                      </td>

                      {/* Amount */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-right font-mono font-medium text-sm">
                        <span
                          className={
                            isCredit ? "text-emerald-400" : "text-rose-400"
                          }
                        >
                          {isCredit ? "+" : "-"}
                          {formatCurrency(record.amount, record.currency)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalCount > pageSize && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-[#1A1A1A] bg-[#0A0A0A]">
            <p className="text-xs text-[#718096]">
              Showing{" "}
              <span className="text-white font-medium">
                {(page - 1) * pageSize + 1}
              </span>{" "}
              to{" "}
              <span className="text-white font-medium">
                {Math.min(page * pageSize, totalCount)}
              </span>{" "}
              of{" "}
              <span className="text-white font-medium">
                {totalCount.toLocaleString()}
              </span>{" "}
              transactions
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page <= 1 || isFetching}
                className="px-3 py-1.5 text-xs font-medium text-[#CBD5E0] bg-[#111111] hover:bg-[#1A1A1A] border border-[#1A1A1A] rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Previous
              </button>
              <span className="text-xs text-[#718096] px-2">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages || isFetching}
                className="px-3 py-1.5 text-xs font-medium text-[#CBD5E0] bg-[#111111] hover:bg-[#1A1A1A] border border-[#1A1A1A] rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Record Entry Modal */}
      <RecordLedgerEntryModal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        onSubmit={async (payload) => {
          await createEntryMutation.mutateAsync(payload);
        }}
        isSubmitting={createEntryMutation.isPending}
      />
    </div>
  );
}
