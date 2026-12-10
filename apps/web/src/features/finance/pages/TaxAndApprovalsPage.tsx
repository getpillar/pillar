import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calculator,
  CheckCircle2,
  GitBranch,
  Percent,
  Plus,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge, type StatusVariant } from "@/components/ui/StatusBadge";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { taxAndApprovalsApi } from "@/lib/api/tax-and-approvals.api";
import { taxAndApprovalKeys } from "@/lib/query-keys";
import {
  formatCurrency,
  type ApprovalEntityType,
  type ApprovalRole,
  type ComputedTaxSummaryDTO,
  type RetainageTaxRule,
  type TaxRegime,
  type WithholdingBase,
} from "@pillar/shared";

const TAX_REGIMES: TaxRegime[] = [
  "GST",
  "VAT",
  "SALES_TAX",
  "WITHHOLDING",
  "COMPOSITE",
];

const ENTITY_TYPES: ApprovalEntityType[] = [
  "PURCHASE_ORDER",
  "CHANGE_ORDER",
  "EXPENSE",
  "PAYMENT_APPLICATION",
  "CHECK_RUN",
];

function getApprovalStatusVariant(status: string): StatusVariant {
  switch (status) {
    case "APPROVED":
      return "success";
    case "PENDING":
      return "warning";
    case "REJECTED":
    case "CANCELLED":
      return "danger";
    default:
      return "neutral";
  }
}

export function TaxAndApprovalsPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<
    "tax-profiles" | "approval-matrices" | "approvals"
  >("tax-profiles");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Tax Profile form state
  const [taxName, setTaxName] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [regime, setRegime] = useState<TaxRegime>("GST");
  const [countryCode, setCountryCode] = useState("IN");
  const [indirectTaxRate, setIndirectTaxRate] = useState("18");
  const [withholdingRate, setWithholdingRate] = useState("2");
  const [withholdingCode, setWithholdingCode] = useState("TDS_194C");
  const [withholdingBase, setWithholdingBase] =
    useState<WithholdingBase>("SUBTOTAL");
  const [retainageTaxRule, setRetainageTaxRule] =
    useState<RetainageTaxRule>("ON_GROSS");
  const [isRecoverableInputCredit, setIsRecoverableInputCredit] =
    useState(true);

  // Live tax calculator state
  const [previewProfileId, setPreviewProfileId] = useState("");
  const [previewSubtotal, setPreviewSubtotal] = useState("100000");
  const [previewRetainage, setPreviewRetainage] = useState("10000");
  const [previewResult, setPreviewResult] =
    useState<ComputedTaxSummaryDTO | null>(null);

  // Approval matrix form state
  const [matrixName, setMatrixName] = useState("");
  const [matrixEntityType, setMatrixEntityType] =
    useState<ApprovalEntityType>("PURCHASE_ORDER");
  const [minAmount, setMinAmount] = useState("25000");
  const [maxAmount, setMaxAmount] = useState("250000");
  const [steps, setSteps] = useState<
    Array<{ stepOrder: number; requiredRole: ApprovalRole; stepLabel: string }>
  >([
    { stepOrder: 1, requiredRole: "manager", stepLabel: "PM Sign-Off" },
    { stepOrder: 2, requiredRole: "admin", stepLabel: "Director Approval" },
  ]);

  // Queue filter state
  const [queueFilter, setQueueFilter] = useState<
    "PENDING" | "APPROVED" | "REJECTED" | ""
  >("PENDING");

  const taxProfilesQuery = useQuery({
    queryKey: taxAndApprovalKeys.taxProfiles(false),
    queryFn: () => taxAndApprovalsApi.listTaxProfiles(false),
  });

  const matricesQuery = useQuery({
    queryKey: taxAndApprovalKeys.approvalMatrices(),
    queryFn: () => taxAndApprovalsApi.listApprovalMatrices(),
  });

  const approvalsQuery = useQuery({
    queryKey: taxAndApprovalKeys.approvalRequests({ status: queueFilter }),
    queryFn: () =>
      taxAndApprovalsApi.listApprovalRequests(
        queueFilter ? { status: queueFilter } : undefined,
      ),
  });

  const createTaxMutation = useMutation({
    mutationFn: taxAndApprovalsApi.createTaxProfile,
    onSuccess: () => {
      setErrorMessage(null);
      setTaxName("");
      setTaxCode("");
      queryClient.invalidateQueries({
        queryKey: taxAndApprovalKeys.taxProfiles(false),
      });
    },
    onError: (err: unknown) => {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to create tax profile.",
      );
    },
  });

  const deleteTaxMutation = useMutation({
    mutationFn: taxAndApprovalsApi.deleteTaxProfile,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: taxAndApprovalKeys.taxProfiles(false),
      });
    },
  });

  const previewTaxMutation = useMutation({
    mutationFn: taxAndApprovalsApi.previewTax,
    onSuccess: (summary) => {
      setErrorMessage(null);
      setPreviewResult(summary);
    },
    onError: (err: unknown) => {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to calculate tax preview.",
      );
    },
  });

  const createMatrixMutation = useMutation({
    mutationFn: taxAndApprovalsApi.createApprovalMatrix,
    onSuccess: () => {
      setErrorMessage(null);
      setMatrixName("");
      queryClient.invalidateQueries({
        queryKey: taxAndApprovalKeys.approvalMatrices(),
      });
    },
    onError: (err: unknown) => {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Failed to create approval matrix rule.",
      );
    },
  });

  const deleteMatrixMutation = useMutation({
    mutationFn: taxAndApprovalsApi.deleteApprovalMatrix,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: taxAndApprovalKeys.approvalMatrices(),
      });
    },
  });

  const approveRequestMutation = useMutation({
    mutationFn: ({ id }: { id: string }) =>
      taxAndApprovalsApi.approveRequest(id),
    onSuccess: () => {
      setErrorMessage(null);
      queryClient.invalidateQueries({ queryKey: taxAndApprovalKeys.all });
    },
    onError: (err: unknown) => {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to approve request.",
      );
    },
  });

  const rejectRequestMutation = useMutation({
    mutationFn: ({ id }: { id: string }) =>
      taxAndApprovalsApi.rejectRequest(id, "Rejected via Approval Queue"),
    onSuccess: () => {
      setErrorMessage(null);
      queryClient.invalidateQueries({ queryKey: taxAndApprovalKeys.all });
    },
    onError: (err: unknown) => {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to reject request.",
      );
    },
  });

  const handleCreateTaxProfile = (e: FormEvent) => {
    e.preventDefault();
    const rateNum = Number(indirectTaxRate) || 0;
    const components =
      regime === "GST" && rateNum > 0
        ? [
            { code: "CGST", label: "Central GST", ratePercent: rateNum / 2 },
            { code: "SGST", label: "State GST", ratePercent: rateNum / 2 },
          ]
        : [];

    createTaxMutation.mutate({
      name: taxName.trim(),
      code: taxCode.trim(),
      regime,
      countryCode: countryCode.trim().toUpperCase(),
      indirectTaxRate: rateNum,
      components,
      withholdingRate: Number(withholdingRate) || 0,
      withholdingCode: withholdingCode.trim() || null,
      withholdingBase,
      retainageTaxRule,
      isRecoverableInputCredit,
      isDefault: false,
    });
  };

  const handlePreviewTax = (e: FormEvent) => {
    e.preventDefault();
    previewTaxMutation.mutate({
      taxProfileId: previewProfileId || null,
      entityType: "PAYMENT_APPLICATION",
      subtotal: Number(previewSubtotal) || 0,
      retainageAmount: Number(previewRetainage) || 0,
      shippingCost: 0,
    });
  };

  const handleCreateMatrix = (e: FormEvent) => {
    e.preventDefault();
    createMatrixMutation.mutate({
      name: matrixName.trim(),
      entityType: matrixEntityType,
      minAmount: Number(minAmount) || 0,
      maxAmount: maxAmount.trim() ? Number(maxAmount) : null,
      priority: 10,
      isActive: true,
      steps: steps.map((s, idx) => ({
        stepOrder: idx + 1,
        requiredRole: s.requiredRole,
        stepLabel: s.stepLabel.trim() || `Step ${idx + 1}`,
      })),
    });
  };

  const taxProfiles = taxProfilesQuery.data ?? [];
  const matrices = matricesQuery.data ?? [];
  const approvalRequests = approvalsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tax Engine & Approval Matrices"
        description="Configure GST, VAT, Sales Tax, TDS withholding, retainage tax rules, and multi-tier sequential approval thresholds."
      />

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {errorMessage}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Tax and approval governance tabs"
        className="flex flex-wrap gap-2 border-b border-border pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "tax-profiles"}
          onClick={() => setActiveTab("tax-profiles")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "tax-profiles"
              ? "bg-primary text-primary-foreground"
              : "bg-surface text-text-secondary hover:text-text-primary"
          }`}
        >
          <Percent className="h-4 w-4" />
          Tax Profiles &amp; TDS ({taxProfiles.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "approval-matrices"}
          onClick={() => setActiveTab("approval-matrices")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "approval-matrices"
              ? "bg-primary text-primary-foreground"
              : "bg-surface text-text-secondary hover:text-text-primary"
          }`}
        >
          <GitBranch className="h-4 w-4" />
          Approval Matrices ({matrices.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "approvals"}
          onClick={() => setActiveTab("approvals")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "approvals"
              ? "bg-primary text-primary-foreground"
              : "bg-surface text-text-secondary hover:text-text-primary"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          Approval Queue ({approvalRequests.length})
        </button>
      </div>

      {activeTab === "tax-profiles" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-xl border border-border bg-card p-5">
              <h2 className="mb-4 text-base font-semibold text-text-primary">
                Configured Tax &amp; Withholding Profiles
              </h2>
              {taxProfilesQuery.isLoading ? (
                <TableSkeleton rows={4} />
              ) : taxProfiles.length === 0 ? (
                <EmptyState
                  icon={<Percent className="h-8 w-8 text-text-muted" />}
                  title="No tax profiles configured"
                  description="Create a GST, VAT, Sales Tax, or TDS withholding profile to standardize tax lines across POs, Invoices, and Pay Apps."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border text-xs uppercase text-text-muted">
                      <tr>
                        <th className="py-2 pr-4">Code / Name</th>
                        <th className="py-2 pr-4">Regime</th>
                        <th className="py-2 pr-4 text-right">Indirect %</th>
                        <th className="py-2 pr-4 text-right">TDS / WHT %</th>
                        <th className="py-2 pr-4">Retainage Rule</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {taxProfiles.map((profile) => (
                        <tr key={profile.id}>
                          <td className="py-3 pr-4">
                            <div className="font-medium text-text-primary">
                              {profile.code}
                            </div>
                            <div className="text-xs text-text-muted">
                              {profile.name} ({profile.countryCode})
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge
                              variant="neutral"
                              label={profile.regime}
                            />
                          </td>
                          <td className="py-3 pr-4 text-right font-mono">
                            {Number(profile.indirectTaxRate).toFixed(2)}%
                          </td>
                          <td className="py-3 pr-4 text-right font-mono">
                            {Number(profile.withholdingRate).toFixed(2)}%
                            {profile.withholdingCode
                              ? ` (${profile.withholdingCode})`
                              : ""}
                          </td>
                          <td className="py-3 pr-4 text-xs text-text-secondary">
                            {profile.retainageTaxRule}
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              aria-label={`Delete tax profile ${profile.code}`}
                              onClick={() =>
                                deleteTaxMutation.mutate(profile.id)
                              }
                              className="rounded p-1.5 text-text-muted hover:bg-red-500/10 hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <form
              onSubmit={handleCreateTaxProfile}
              className="rounded-xl border border-border bg-card p-5"
            >
              <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-text-primary">
                <Plus className="h-4 w-4 text-primary" />
                Add Tax &amp; Withholding Profile
              </h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label
                    htmlFor="tax-name"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Profile Name
                  </label>
                  <input
                    id="tax-name"
                    required
                    value={taxName}
                    onChange={(e) => setTaxName(e.target.value)}
                    placeholder="India GST 18% + TDS 2%"
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tax-code"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Code
                  </label>
                  <input
                    id="tax-code"
                    required
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value)}
                    placeholder="IN_GST18_TDS2"
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm uppercase text-text-primary"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tax-regime"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Tax Regime
                  </label>
                  <select
                    id="tax-regime"
                    value={regime}
                    onChange={(e) => setRegime(e.target.value as TaxRegime)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                  >
                    {TAX_REGIMES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="tax-country"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Country ISO
                  </label>
                  <input
                    id="tax-country"
                    required
                    maxLength={5}
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm uppercase text-text-primary"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tax-indirect-rate"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Indirect Tax Rate (%)
                  </label>
                  <input
                    id="tax-indirect-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={indirectTaxRate}
                    onChange={(e) => setIndirectTaxRate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tax-withholding-rate"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Withholding / TDS Rate (%)
                  </label>
                  <input
                    id="tax-withholding-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={withholdingRate}
                    onChange={(e) => setWithholdingRate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tax-withholding-code"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    TDS Section Code
                  </label>
                  <input
                    id="tax-withholding-code"
                    value={withholdingCode}
                    onChange={(e) => setWithholdingCode(e.target.value)}
                    placeholder="TDS_194C"
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm uppercase text-text-primary"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tax-withholding-base"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Withholding Base
                  </label>
                  <select
                    id="tax-withholding-base"
                    value={withholdingBase}
                    onChange={(e) =>
                      setWithholdingBase(e.target.value as WithholdingBase)
                    }
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                  >
                    <option value="SUBTOTAL">Subtotal (Excl. Tax)</option>
                    <option value="SUBTOTAL_PLUS_TAX">
                      Gross (Subtotal + Tax)
                    </option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="tax-retainage-rule"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Retainage Tax Rule
                  </label>
                  <select
                    id="tax-retainage-rule"
                    value={retainageTaxRule}
                    onChange={(e) =>
                      setRetainageTaxRule(e.target.value as RetainageTaxRule)
                    }
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                  >
                    <option value="ON_GROSS">Tax On Gross Work</option>
                    <option value="ON_NET_AFTER_RETAINAGE">
                      Tax On Net After Retainage
                    </option>
                    <option value="EXEMPT_ON_RETAINAGE">
                      Exempt On Retainage Held
                    </option>
                  </select>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-sm text-text-secondary">
                  <input
                    type="checkbox"
                    checked={isRecoverableInputCredit}
                    onChange={(e) =>
                      setIsRecoverableInputCredit(e.target.checked)
                    }
                    className="rounded border-border"
                  />
                  Eligible for Recoverable Input Tax Credit (ITC)
                </label>
                <button
                  type="submit"
                  disabled={createTaxMutation.isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {createTaxMutation.isPending
                    ? "Saving..."
                    : "Create Tax Profile"}
                </button>
              </div>
            </form>
          </div>

          <form
            onSubmit={handlePreviewTax}
            className="h-fit rounded-xl border border-border bg-card p-5"
          >
            <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-text-primary">
              <Calculator className="h-4 w-4 text-primary" />
              Live Tax &amp; TDS Simulator
            </h3>
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="sim-profile"
                  className="mb-1 block text-xs font-medium text-text-secondary"
                >
                  Tax Profile
                </label>
                <select
                  id="sim-profile"
                  value={previewProfileId}
                  onChange={(e) => setPreviewProfileId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                >
                  <option value="">Select profile...</option>
                  {taxProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="sim-subtotal"
                  className="mb-1 block text-xs font-medium text-text-secondary"
                >
                  Net Certified / Subtotal
                </label>
                <input
                  id="sim-subtotal"
                  type="number"
                  min="0"
                  step="0.01"
                  value={previewSubtotal}
                  onChange={(e) => setPreviewSubtotal(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="sim-retainage"
                  className="mb-1 block text-xs font-medium text-text-secondary"
                >
                  Retainage Held
                </label>
                <input
                  id="sim-retainage"
                  type="number"
                  min="0"
                  step="0.01"
                  value={previewRetainage}
                  onChange={(e) => setPreviewRetainage(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <button
                type="submit"
                disabled={previewTaxMutation.isPending}
                className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {previewTaxMutation.isPending
                  ? "Calculating..."
                  : "Compute Tax Breakdown"}
              </button>
            </div>

            {previewResult && (
              <div className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
                <div className="flex justify-between text-text-secondary">
                  <span>Taxable Base</span>
                  <span className="font-mono">
                    {formatCurrency(previewResult.taxableBase)}
                  </span>
                </div>
                <div className="flex justify-between text-text-secondary">
                  <span>Indirect Tax ({previewResult.indirectTaxRate}%)</span>
                  <span className="font-mono text-emerald-400">
                    +{formatCurrency(previewResult.taxAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-text-secondary">
                  <span>
                    TDS Withholding ({previewResult.withholdingRate}%)
                  </span>
                  <span className="font-mono text-amber-400">
                    -{formatCurrency(previewResult.withholdingAmount)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-border pt-2 font-semibold text-text-primary">
                  <span>Net Payable</span>
                  <span className="font-mono">
                    {formatCurrency(previewResult.netPayable)}
                  </span>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {activeTab === "approval-matrices" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold text-text-primary">
              Multi-Tier Monetary Approval Rules
            </h2>
            {matricesQuery.isLoading ? (
              <TableSkeleton rows={4} />
            ) : matrices.length === 0 ? (
              <EmptyState
                icon={<GitBranch className="h-8 w-8 text-text-muted" />}
                title="No approval matrix thresholds configured"
                description="Define threshold bands (e.g. $25k–$250k requiring PM + Director, >$250k requiring PM + Director + CFO)."
              />
            ) : (
              <div className="space-y-3">
                {matrices.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-text-primary">
                          {rule.name}
                        </span>
                        <StatusBadge
                          variant="neutral"
                          label={rule.entityType}
                        />
                      </div>
                      <p className="text-xs text-text-secondary">
                        Range: {formatCurrency(Number(rule.minAmount))} –{" "}
                        {rule.maxAmount !== null && rule.maxAmount !== undefined
                          ? formatCurrency(Number(rule.maxAmount))
                          : "No upper limit"}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {rule.steps.map((s) => (
                          <span
                            key={s.id}
                            className="rounded border border-border bg-card px-2 py-0.5 text-xs text-text-secondary"
                          >
                            {s.stepOrder}. {s.stepLabel} ({s.requiredRole})
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete matrix rule ${rule.name}`}
                      onClick={() => deleteMatrixMutation.mutate(rule.id)}
                      className="rounded p-1.5 text-text-muted hover:bg-red-500/10 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleCreateMatrix}
            className="rounded-xl border border-border bg-card p-5"
          >
            <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-text-primary">
              <Plus className="h-4 w-4 text-primary" />
              Create Approval Tier Rule
            </h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="matrix-name"
                  className="mb-1 block text-xs font-medium text-text-secondary"
                >
                  Rule Name
                </label>
                <input
                  id="matrix-name"
                  required
                  value={matrixName}
                  onChange={(e) => setMatrixName(e.target.value)}
                  placeholder="PO Tier 2 ($25k–$250k)"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="matrix-entity"
                  className="mb-1 block text-xs font-medium text-text-secondary"
                >
                  Entity Type
                </label>
                <select
                  id="matrix-entity"
                  value={matrixEntityType}
                  onChange={(e) =>
                    setMatrixEntityType(e.target.value as ApprovalEntityType)
                  }
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                >
                  {ENTITY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="matrix-min"
                  className="mb-1 block text-xs font-medium text-text-secondary"
                >
                  Min Amount (inclusive)
                </label>
                <input
                  id="matrix-min"
                  type="number"
                  min="0"
                  step="0.01"
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="matrix-max"
                  className="mb-1 block text-xs font-medium text-text-secondary"
                >
                  Max Amount (optional)
                </label>
                <input
                  id="matrix-max"
                  type="number"
                  min="0"
                  step="0.01"
                  value={maxAmount}
                  onChange={(e) => setMaxAmount(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">
                  Sequential Sign-Off Steps
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSteps((prev) => [
                      ...prev,
                      {
                        stepOrder: prev.length + 1,
                        requiredRole: "owner",
                        stepLabel: "CFO Sign-Off",
                      },
                    ])
                  }
                  className="text-xs font-medium text-primary hover:underline"
                >
                  + Add Step
                </button>
              </div>
              {steps.map((step, idx) => (
                <div key={idx} className="grid gap-3 sm:grid-cols-3">
                  <input
                    value={step.stepLabel}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, stepLabel: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="Step label"
                    className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text-primary"
                  />
                  <select
                    value={step.requiredRole}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                requiredRole: e.target.value as ApprovalRole,
                              }
                            : item,
                        ),
                      )
                    }
                    className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text-primary"
                  >
                    <option value="manager">Manager (PM)</option>
                    <option value="admin">Admin (Director)</option>
                    <option value="owner">Owner (CFO / Executive)</option>
                  </select>
                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSteps((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-left text-xs text-red-400 hover:underline"
                    >
                      Remove step
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={createMatrixMutation.isPending}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {createMatrixMutation.isPending
                  ? "Saving..."
                  : "Save Approval Rule"}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "approvals" && (
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-text-primary">
              Multi-Step Approval Queue
            </h2>
            <select
              aria-label="Filter approval requests by status"
              value={queueFilter}
              onChange={(e) =>
                setQueueFilter(
                  e.target.value as "PENDING" | "APPROVED" | "REJECTED" | "",
                )
              }
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text-primary"
            >
              <option value="PENDING">Pending Approvals</option>
              <option value="APPROVED">Completed</option>
              <option value="REJECTED">Rejected</option>
              <option value="">All Requests</option>
            </select>
          </div>

          {approvalsQuery.isLoading ? (
            <TableSkeleton rows={4} />
          ) : approvalRequests.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-8 w-8 text-text-muted" />}
              title="No matching approval workflows"
              description="Multi-step approval items appear automatically when high-value POs, Change Orders, Expenses, Pay Apps, or Check Runs exceed tier limits."
            />
          ) : (
            <div className="space-y-3">
              {approvalRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-text-primary">
                        {req.entityType} ({req.entityId.slice(0, 8)}…)
                      </span>
                      <StatusBadge
                        variant={getApprovalStatusVariant(req.status)}
                        label={req.status}
                      />
                      <span className="font-mono text-sm text-primary">
                        {formatCurrency(Number(req.amount), req.currency)}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary">
                      Step {req.currentStep} of {req.totalSteps}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {req.steps.map((s) => (
                        <span
                          key={s.id}
                          className={`rounded border px-2 py-0.5 text-xs ${
                            s.status === "APPROVED"
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : s.status === "REJECTED"
                                ? "border-red-500/40 bg-red-500/10 text-red-300"
                                : "border-border bg-card text-text-secondary"
                          }`}
                        >
                          {s.stepOrder}. {s.stepLabel} ({s.requiredRole}) —{" "}
                          {s.status}
                        </span>
                      ))}
                    </div>
                  </div>
                  {req.status === "PENDING" && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          approveRequestMutation.mutate({ id: req.id })
                        }
                        disabled={approveRequestMutation.isPending}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve Step {req.currentStep}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          rejectRequestMutation.mutate({ id: req.id })
                        }
                        disabled={rejectRequestMutation.isPending}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
