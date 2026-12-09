import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CalendarCheck,
  Coins,
  Lock,
  Plus,
  Unlock,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge, type StatusVariant } from "@/components/ui/StatusBadge";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { enterpriseFinanceApi } from "@/lib/api/enterprise-finance.api";
import { enterpriseFinanceKeys } from "@/lib/query-keys";
import {
  formatCurrency,
  type AccountingPeriodStatus,
  type LegalEntityType,
} from "@pillar/shared";

const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "INR", "AUD"];

function getPeriodStatusVariant(status: string): StatusVariant {
  switch (status) {
    case "open":
      return "success";
    case "soft_closed":
      return "warning";
    case "hard_closed":
      return "danger";
    default:
      return "neutral";
  }
}

export function EnterpriseConsolidationPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<
    "consolidation" | "periods" | "fx"
  >("consolidation");
  const [reportingCurrency, setReportingCurrency] = useState<string>("USD");
  const [rootEntityId, setRootEntityId] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);

  // Legal Entity Form
  const [entityName, setEntityName] = useState("");
  const [entityCode, setEntityCode] = useState("");
  const [entityType, setEntityType] = useState<LegalEntityType>("spv");
  const [parentEntityId, setParentEntityId] = useState("");
  const [entityBaseCurrency, setEntityBaseCurrency] = useState("USD");
  const [ownershipPct, setOwnershipPct] = useState("100");

  // Accounting Period Form
  const [periodName, setPeriodName] = useState("2026-12");
  const [fiscalYear, setFiscalYear] = useState("2026");
  const [periodNumber, setPeriodNumber] = useState("12");
  const [startDate, setStartDate] = useState("2026-12-01");
  const [endDate, setEndDate] = useState("2026-12-31");

  // FX Rate Form
  const [quoteCurrency, setQuoteCurrency] = useState("EUR");
  const [fxBaseCurrency, setFxBaseCurrency] = useState("USD");
  const [fxRateValue, setFxRateValue] = useState("1.10");
  const [fxEffectiveDate, setFxEffectiveDate] = useState("2026-12-01");

  const entitiesQuery = useQuery({
    queryKey: enterpriseFinanceKeys.entities(),
    queryFn: () => enterpriseFinanceApi.listLegalEntities(),
  });

  const consolidationQuery = useQuery({
    queryKey: enterpriseFinanceKeys.consolidation({
      reportingCurrency,
      rootEntityId: rootEntityId || undefined,
    }),
    queryFn: () =>
      enterpriseFinanceApi.getConsolidationSummary({
        reportingCurrency,
        rootEntityId: rootEntityId || undefined,
      }),
  });

  const periodsQuery = useQuery({
    queryKey: enterpriseFinanceKeys.periods(),
    queryFn: () => enterpriseFinanceApi.listAccountingPeriods(),
  });

  const fxRatesQuery = useQuery({
    queryKey: enterpriseFinanceKeys.fxRates(),
    queryFn: () => enterpriseFinanceApi.listFxRates(),
  });

  const invalidateEnterpriseFinance = () => {
    void queryClient.invalidateQueries({ queryKey: enterpriseFinanceKeys.all });
  };

  const createEntityMutation = useMutation({
    mutationFn: enterpriseFinanceApi.createLegalEntity,
    onSuccess: () => {
      setFormError(null);
      setEntityName("");
      setEntityCode("");
      invalidateEnterpriseFinance();
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : "Failed to create legal entity.",
      );
    },
  });

  const createPeriodMutation = useMutation({
    mutationFn: enterpriseFinanceApi.createAccountingPeriod,
    onSuccess: () => {
      setFormError(null);
      invalidateEnterpriseFinance();
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : "Failed to create fiscal period.",
      );
    },
  });

  const transitionPeriodMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: AccountingPeriodStatus;
    }) => enterpriseFinanceApi.transitionAccountingPeriod(id, { status }),
    onSuccess: () => {
      setFormError(null);
      invalidateEnterpriseFinance();
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : "Failed to update period status.",
      );
    },
  });

  const upsertFxMutation = useMutation({
    mutationFn: enterpriseFinanceApi.upsertFxRate,
    onSuccess: () => {
      setFormError(null);
      invalidateEnterpriseFinance();
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : "Failed to save FX rate.",
      );
    },
  });

  const handleCreateEntity = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    createEntityMutation.mutate({
      name: entityName,
      code: entityCode,
      entityType,
      parentEntityId: parentEntityId || null,
      baseCurrency: entityBaseCurrency,
      ownershipPercentage: Number(ownershipPct) || 100,
    });
  };

  const handleCreatePeriod = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    createPeriodMutation.mutate({
      name: periodName,
      fiscalYear: Number(fiscalYear),
      periodNumber: Number(periodNumber),
      startDate,
      endDate,
      status: "open",
    });
  };

  const handleUpsertFx = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    upsertFxMutation.mutate({
      quoteCurrency,
      baseCurrency: fxBaseCurrency,
      rate: Number(fxRateValue),
      effectiveDate: fxEffectiveDate,
      source: "manual",
    });
  };

  const report = consolidationQuery.data;
  const entities = entitiesQuery.data ?? [];
  const periods = periodsQuery.data ?? [];
  const fxRates = fxRatesQuery.data ?? [];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <PageHeader
        title="Multi-Entity Consolidation & Fiscal Controls"
        description="Manage subsidiary/SPV hierarchy, accounting period close locks, and multi-currency FX translation."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Root legal entity filter"
              value={rootEntityId}
              onChange={(e) => setRootEntityId(e.target.value)}
              className="px-3 py-2 bg-[#141414] border border-[#2E2E2E] text-white text-xs rounded focus:outline-none focus:border-[#A68B5B]"
            >
              <option value="">All Legal Entities</option>
              {entities.map((ent) => (
                <option key={ent.id} value={ent.id}>
                  {ent.code} — {ent.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Reporting currency"
              value={reportingCurrency}
              onChange={(e) => setReportingCurrency(e.target.value)}
              className="px-3 py-2 bg-[#141414] border border-[#2E2E2E] text-white text-xs rounded focus:outline-none focus:border-[#A68B5B]"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  Reporting: {c}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {formError && (
        <div className="px-4 py-3 bg-red-950/40 border border-red-900/60 text-red-300 text-xs rounded">
          {formError}
        </div>
      )}

      {/* Summary Metrics */}
      {report && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#121212] border border-[#1E1E1E] rounded p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#8A8A8A]">
              Consolidated Net Balance
            </span>
            <div className="text-2xl font-semibold text-white mt-1">
              {formatCurrency(report.totalNetBalance, report.reportingCurrency)}
            </div>
          </div>
          <div className="bg-[#121212] border border-[#1E1E1E] rounded p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#8A8A8A]">
              Ownership-Adjusted Net
            </span>
            <div className="text-2xl font-semibold text-[#D4B982] mt-1">
              {formatCurrency(
                report.totalEffectiveOwnershipNetBalance,
                report.reportingCurrency,
              )}
            </div>
          </div>
          <div className="bg-[#121212] border border-[#1E1E1E] rounded p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#8A8A8A]">
              Approved Expenses ({report.reportingCurrency})
            </span>
            <div className="text-2xl font-semibold text-white mt-1">
              {formatCurrency(
                report.totalApprovedExpenses,
                report.reportingCurrency,
              )}
            </div>
          </div>
          <div className="bg-[#121212] border border-[#1E1E1E] rounded p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#8A8A8A]">
              Open PO Commitments
            </span>
            <div className="text-2xl font-semibold text-white mt-1">
              {formatCurrency(
                report.totalOpenCommitments,
                report.reportingCurrency,
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-[#1E1E1E] gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("consolidation")}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
            activeTab === "consolidation"
              ? "border-[#A68B5B] text-white"
              : "border-transparent text-[#8A8A8A] hover:text-white"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Entities & Consolidation ({entities.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("periods")}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
            activeTab === "periods"
              ? "border-[#A68B5B] text-white"
              : "border-transparent text-[#8A8A8A] hover:text-white"
          }`}
        >
          <CalendarCheck className="h-3.5 w-3.5" />
          Accounting Periods ({periods.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("fx")}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
            activeTab === "fx"
              ? "border-[#A68B5B] text-white"
              : "border-transparent text-[#8A8A8A] hover:text-white"
          }`}
        >
          <Coins className="h-3.5 w-3.5" />
          FX Rates ({fxRates.length})
        </button>
      </div>

      {/* Tab 1: Consolidation & Legal Entities */}
      {activeTab === "consolidation" && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateEntity}
            className="bg-[#121212] border border-[#1E1E1E] rounded p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Entity / SPV Name
              </label>
              <input
                type="text"
                required
                value={entityName}
                onChange={(e) => setEntityName(e.target.value)}
                placeholder="e.g. Midtown Tower SPV LLC"
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Code
              </label>
              <input
                type="text"
                required
                value={entityCode}
                onChange={(e) => setEntityCode(e.target.value)}
                placeholder="SPV-01"
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Type / Currency
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Entity type"
                  value={entityType}
                  onChange={(e) =>
                    setEntityType(e.target.value as LegalEntityType)
                  }
                  className="flex-1 px-2 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
                >
                  <option value="holding">Holding</option>
                  <option value="subsidiary">Subsidiary</option>
                  <option value="spv">SPV</option>
                  <option value="jv">JV</option>
                </select>
                <select
                  aria-label="Entity base currency"
                  value={entityBaseCurrency}
                  onChange={(e) => setEntityBaseCurrency(e.target.value)}
                  className="w-20 px-2 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Parent / Own %
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Parent legal entity"
                  value={parentEntityId}
                  onChange={(e) => setParentEntityId(e.target.value)}
                  className="flex-1 px-2 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
                >
                  <option value="">Top-Level</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.code}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={ownershipPct}
                  onChange={(e) => setOwnershipPct(e.target.value)}
                  aria-label="Ownership percentage"
                  className="w-16 px-2 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={createEntityMutation.isPending}
              className="px-4 py-2 bg-[#A68B5B] hover:bg-[#B89D6D] text-black font-medium text-xs rounded flex items-center justify-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Entity
            </button>
          </form>

          {consolidationQuery.isLoading ? (
            <TableSkeleton rows={4} columns={6} />
          ) : !report || report.entities.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-7 w-7 text-[#A68B5B]" />}
              title="No legal entities configured"
              description="Add your holding company, subsidiaries, or project SPVs above to consolidate multi-currency financials."
            />
          ) : (
            <div className="bg-[#121212] border border-[#1E1E1E] rounded overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0A0A0A] border-b border-[#1E1E1E] text-[#8A8A8A] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Own %</th>
                    <th className="px-4 py-3">FX Rate</th>
                    <th className="px-4 py-3 text-right">Local Net</th>
                    <th className="px-4 py-3 text-right">
                      Consolidated ({report.reportingCurrency})
                    </th>
                    <th className="px-4 py-3 text-right">
                      Effective Net ({report.reportingCurrency})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {report.entities.map((row) => (
                    <tr key={row.entityId} className="hover:bg-[#171717]">
                      <td className="px-4 py-3 text-white font-medium">
                        {row.code} — {row.name}
                      </td>
                      <td className="px-4 py-3 uppercase text-[#A3A3A3]">
                        {row.entityType}
                      </td>
                      <td className="px-4 py-3 text-[#D4D4D8]">
                        {row.ownershipPercentage}%
                      </td>
                      <td className="px-4 py-3 font-mono text-[#A3A3A3]">
                        1 {row.entityBaseCurrency} = {row.fxRateToReporting}{" "}
                        {row.reportingCurrency}
                      </td>
                      <td className="px-4 py-3 text-right text-[#D4D4D8]">
                        {formatCurrency(
                          row.netLedgerBase,
                          row.entityBaseCurrency,
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-white font-medium">
                        {formatCurrency(
                          row.consolidatedNetBalance,
                          row.reportingCurrency,
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-[#D4B982] font-medium">
                        {formatCurrency(
                          row.effectiveOwnershipNetBalance,
                          row.reportingCurrency,
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Accounting Periods */}
      {activeTab === "periods" && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreatePeriod}
            className="bg-[#121212] border border-[#1E1E1E] rounded p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Period Name
              </label>
              <input
                type="text"
                required
                value={periodName}
                onChange={(e) => setPeriodName(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Year
              </label>
              <input
                type="number"
                required
                value={fiscalYear}
                onChange={(e) => setFiscalYear(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Period #
              </label>
              <input
                type="number"
                required
                min={1}
                max={13}
                value={periodNumber}
                onChange={(e) => setPeriodNumber(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                End Date
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={createPeriodMutation.isPending}
              className="px-4 py-2 bg-[#A68B5B] hover:bg-[#B89D6D] text-black font-medium text-xs rounded"
            >
              Open Period
            </button>
          </form>

          {periodsQuery.isLoading ? (
            <TableSkeleton rows={4} columns={5} />
          ) : periods.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck className="h-7 w-7 text-[#A68B5B]" />}
              title="No fiscal periods defined"
              description="Define fiscal months or quarters to lock historical periods against back-dated financial postings."
            />
          ) : (
            <div className="bg-[#121212] border border-[#1E1E1E] rounded overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0A0A0A] border-b border-[#1E1E1E] text-[#8A8A8A] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3">Range</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {periods.map((period) => (
                    <tr key={period.id} className="hover:bg-[#171717]">
                      <td className="px-4 py-3 text-white font-medium">
                        {period.name} (FY{period.fiscalYear} P
                        {period.periodNumber})
                      </td>
                      <td className="px-4 py-3 text-[#A3A3A3] font-mono">
                        {String(period.startDate).slice(0, 10)} →{" "}
                        {String(period.endDate).slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant={getPeriodStatusVariant(period.status)}
                          label={period.status.replace("_", " ")}
                        />
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {period.status === "open" && (
                          <button
                            type="button"
                            onClick={() =>
                              transitionPeriodMutation.mutate({
                                id: period.id,
                                status: "soft_closed",
                              })
                            }
                            className="px-2.5 py-1 text-[11px] bg-amber-950/60 text-amber-300 border border-amber-800/50 rounded"
                          >
                            Soft Close
                          </button>
                        )}
                        {period.status === "soft_closed" && (
                          <button
                            type="button"
                            onClick={() =>
                              transitionPeriodMutation.mutate({
                                id: period.id,
                                status: "open",
                              })
                            }
                            className="px-2.5 py-1 text-[11px] bg-[#1F1F1F] text-white border border-[#333] rounded inline-flex items-center gap-1"
                          >
                            <Unlock className="h-3 w-3" /> Reopen
                          </button>
                        )}
                        {period.status !== "hard_closed" && (
                          <button
                            type="button"
                            onClick={() =>
                              transitionPeriodMutation.mutate({
                                id: period.id,
                                status: "hard_closed",
                              })
                            }
                            className="px-2.5 py-1 text-[11px] bg-red-950/60 text-red-300 border border-red-800/50 rounded inline-flex items-center gap-1"
                          >
                            <Lock className="h-3 w-3" /> Hard Close
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Multi-Currency FX Rates */}
      {activeTab === "fx" && (
        <div className="space-y-6">
          <form
            onSubmit={handleUpsertFx}
            className="bg-[#121212] border border-[#1E1E1E] rounded p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Transaction Currency
              </label>
              <select
                aria-label="Transaction quote currency"
                value={quoteCurrency}
                onChange={(e) => setQuoteCurrency(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Target Base Currency
              </label>
              <select
                aria-label="Target base currency"
                value={fxBaseCurrency}
                onChange={(e) => setFxBaseCurrency(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Rate (1 Quote = X Base)
              </label>
              <input
                type="number"
                step="0.000001"
                required
                value={fxRateValue}
                onChange={(e) => setFxRateValue(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8A8A8A] mb-1">
                Effective Date
              </label>
              <input
                type="date"
                required
                value={fxEffectiveDate}
                onChange={(e) => setFxEffectiveDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2E2E2E] rounded text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={upsertFxMutation.isPending}
              className="px-4 py-2 bg-[#A68B5B] hover:bg-[#B89D6D] text-black font-medium text-xs rounded"
            >
              Save FX Rate
            </button>
          </form>

          {fxRatesQuery.isLoading ? (
            <TableSkeleton rows={4} columns={4} />
          ) : fxRates.length === 0 ? (
            <EmptyState
              icon={<Coins className="h-7 w-7 text-[#A68B5B]" />}
              title="No FX rates registered"
              description="Register conversion rates to translate foreign-currency SPVs and vendor invoices into consolidated reporting currency."
            />
          ) : (
            <div className="bg-[#121212] border border-[#1E1E1E] rounded overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0A0A0A] border-b border-[#1E1E1E] text-[#8A8A8A] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Pair</th>
                    <th className="px-4 py-3">Conversion Rate</th>
                    <th className="px-4 py-3">Effective Date</th>
                    <th className="px-4 py-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {fxRates.map((rate) => (
                    <tr key={rate.id} className="hover:bg-[#171717]">
                      <td className="px-4 py-3 text-white font-medium">
                        {rate.quoteCurrency} → {rate.baseCurrency}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#D4B982]">
                        {String(rate.rate)}
                      </td>
                      <td className="px-4 py-3 text-[#A3A3A3] font-mono">
                        {String(rate.effectiveDate).slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 uppercase text-[#8A8A8A]">
                        {rate.source}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
