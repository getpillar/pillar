import { Link, Routes, Route, useOutletContext } from "react-router-dom";
import { DocsLayout } from "./Layout";
import React, { Suspense, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  HardHat,
  Wallet,
  FolderOpen,
  Shield,
  Settings,
  Wrench,
  ArrowRight,
  Search,
  Copy,
  Check,
  Info,
  AlertTriangle,
  CheckCircle2,
  AlertOctagon,
} from "lucide-react";
const LoadingSpinner = () => (
  <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
);

// Helper to get text content from React children
function getText(node: React.ReactNode): string {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(getText).join("");
  if (typeof node === "object" && node !== null && "props" in node) {
    return getText((node as React.ReactElement).props.children);
  }
  return "";
}

function BlockquoteCallout({
  children,
  theme,
}: {
  children?: React.ReactNode;
  theme: "light" | "dark";
}) {
  const text = getText(children);
  let type: "info" | "warning" | "success" | "danger" = "info";

  if (
    text.toLowerCase().startsWith("warning") ||
    text.toLowerCase().startsWith("caution") ||
    text.toLowerCase().includes("[!warning]") ||
    text.toLowerCase().includes("[!caution]")
  ) {
    type = "warning";
  } else if (
    text.toLowerCase().startsWith("tip") ||
    text.toLowerCase().startsWith("success") ||
    text.toLowerCase().includes("[!tip]") ||
    text.toLowerCase().includes("[!success]")
  ) {
    type = "success";
  } else if (
    text.toLowerCase().startsWith("danger") ||
    text.toLowerCase().startsWith("error") ||
    text.toLowerCase().includes("[!danger]") ||
    text.toLowerCase().includes("[!error]")
  ) {
    type = "danger";
  }

  // eslint-disable-next-line security/detect-object-injection
  const styles = {
    info: {
      bg: theme === "dark" ? "bg-blue-500/5" : "bg-blue-50/50",
      border: theme === "dark" ? "border-blue-500/40" : "border-blue-500",
      text: theme === "dark" ? "text-blue-300" : "text-blue-900",
      icon: (
        <Info
          className={`w-5 h-5 shrink-0 mt-0.5 ${theme === "dark" ? "text-blue-400" : "text-blue-600"}`}
        />
      ),
    },
    warning: {
      bg: theme === "dark" ? "bg-amber-500/5" : "bg-amber-50/50",
      border: theme === "dark" ? "border-amber-500/40" : "border-amber-500",
      text: theme === "dark" ? "text-amber-300" : "text-amber-900",
      icon: (
        <AlertTriangle
          className={`w-5 h-5 shrink-0 mt-0.5 ${theme === "dark" ? "text-amber-400" : "text-amber-600"}`}
        />
      ),
    },
    success: {
      bg: theme === "dark" ? "bg-emerald-500/5" : "bg-emerald-50/50",
      border: theme === "dark" ? "border-emerald-500/40" : "border-emerald-500",
      text: theme === "dark" ? "text-emerald-300" : "text-emerald-950",
      icon: (
        <CheckCircle2
          className={`w-5 h-5 shrink-0 mt-0.5 ${theme === "dark" ? "text-emerald-400" : "text-emerald-600"}`}
        />
      ),
    },
    danger: {
      bg: theme === "dark" ? "bg-rose-500/5" : "bg-rose-50/50",
      border: theme === "dark" ? "border-rose-500/40" : "border-rose-500",
      text: theme === "dark" ? "text-rose-300" : "text-rose-950",
      icon: (
        <AlertOctagon
          className={`w-5 h-5 shrink-0 mt-0.5 ${theme === "dark" ? "text-rose-400" : "text-rose-600"}`}
        />
      ),
    },
  }[type];

  return (
    <div
      className={`my-6 flex gap-3 px-4 py-3.5 border-l-4 transition-colors duration-200 ${styles.border} ${styles.bg} rounded-r-xl ${styles.text}`}
    >
      {styles.icon}
      <div className="text-[14px] leading-relaxed prose-p:my-0 prose-p:text-inherit">
        {children}
      </div>
    </div>
  );
}

function CodeBlock({
  children,
  className,
  theme,
  ...props
}: React.ComponentPropsWithoutRef<"code"> & { theme?: "light" | "dark" }) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || "");
  const codeText = String(children).replace(/\n$/, "");

  const handleCopy = () => {
    navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!className) {
    return (
      <code
        className={`font-mono text-[13px] px-1.5 py-0.5 rounded border font-medium transition-colors ${
          theme === "dark"
            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
            : "bg-emerald-50 text-emerald-800 border-emerald-100"
        }`}
        {...props}
      >
        {children}
      </code>
    );
  }

  return (
    <div
      className={`relative my-6 rounded-xl border overflow-hidden shadow-md transition-colors ${
        theme === "dark"
          ? "bg-[#070708] border-slate-800"
          : "bg-slate-900 border-slate-200"
      }`}
    >
      <div
        className={`flex items-center justify-between px-4 py-2 border-b text-xs font-mono select-none transition-colors ${
          theme === "dark"
            ? "bg-[#0F0F11] border-slate-800 text-slate-500"
            : "bg-slate-850 border-slate-800 text-slate-450"
        }`}
      >
        <span>{match ? match[1] : "code"}</span>
        <button
          onClick={handleCopy}
          className={`flex items-center gap-1 px-2.5 py-1 rounded transition-colors font-sans font-medium border ${
            theme === "dark"
              ? "bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              : "bg-slate-700 border-slate-600 text-slate-300 hover:bg-slate-600 hover:text-white"
          }`}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400 text-[11px]">Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span className="text-[11px]">Copy</span>
            </>
          )}
        </button>
      </div>
      <pre
        className={`p-4 overflow-x-auto m-0 bg-transparent text-[13.5px] leading-relaxed font-mono custom-scrollbar transition-colors ${
          theme === "dark" ? "text-slate-300" : "text-slate-200"
        }`}
      >
        <code className={className} {...props}>
          {children}
        </code>
      </pre>
    </div>
  );
}

function TableRenderer({
  children,
  theme,
}: {
  children?: React.ReactNode;
  theme?: "light" | "dark";
}) {
  return (
    <div
      className={`overflow-x-auto my-6 border rounded-xl shadow-sm custom-scrollbar transition-colors ${
        theme === "dark"
          ? "border-slate-800 bg-[#0A0A0B]"
          : "border-slate-200 bg-white"
      }`}
    >
      <table className="min-w-full divide-y divide-transparent m-0 bg-transparent">
        {children}
      </table>
    </div>
  );
}

const lazyMarkdown = (importPromise: Promise<{ default: string }>) => {
  return React.lazy(async () => {
    const module = await importPromise;
    return {
      default: function MarkdownWrapper() {
        const { theme } = useOutletContext<{ theme: "light" | "dark" }>();
        return (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              code: (props: React.ComponentPropsWithoutRef<"code">) => (
                <CodeBlock theme={theme} {...props} />
              ),
              blockquote: (
                props: React.ComponentPropsWithoutRef<"blockquote">,
              ) => <BlockquoteCallout theme={theme} {...props} />,
              table: (props: React.ComponentPropsWithoutRef<"table">) => (
                <TableRenderer theme={theme} {...props} />
              ),
              thead: ({
                children,
              }: React.ComponentPropsWithoutRef<"thead">) => (
                <thead
                  className={
                    theme === "dark" ? "bg-slate-900/50" : "bg-slate-50"
                  }
                >
                  {children}
                </thead>
              ),
              tbody: ({
                children,
              }: React.ComponentPropsWithoutRef<"tbody">) => (
                <tbody
                  className={`divide-y bg-transparent ${theme === "dark" ? "divide-slate-800" : "divide-slate-100 bg-white"}`}
                >
                  {children}
                </tbody>
              ),
              tr: ({ children }: React.ComponentPropsWithoutRef<"tr">) => (
                <tr
                  className={`transition-colors ${theme === "dark" ? "hover:bg-slate-900/40" : "hover:bg-slate-50/50"}`}
                >
                  {children}
                </tr>
              ),
              th: ({ children }: React.ComponentPropsWithoutRef<"th">) => (
                <th
                  className={`px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider transition-colors ${theme === "dark" ? "text-slate-200" : "text-slate-900"}`}
                >
                  {children}
                </th>
              ),
              td: ({ children }: React.ComponentPropsWithoutRef<"td">) => (
                <td
                  className={`px-4 py-3 text-sm leading-normal transition-colors ${theme === "dark" ? "text-slate-350" : "text-slate-600"}`}
                >
                  {children}
                </td>
              ),
              a: ({
                href,
                children,
                ...props
              }: React.ComponentPropsWithoutRef<"a">) => {
                if (href && href.startsWith("/")) {
                  return (
                    <Link to={href} {...props}>
                      {children}
                    </Link>
                  );
                }
                return (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    {...props}
                  >
                    {children}
                  </a>
                );
              },
            }}
          >
            {module.default}
          </ReactMarkdown>
        );
      },
    };
  });
};

// Phase 3 MDX Files
const AuthenticationPage = lazyMarkdown(
  import("./pages/core/AuthenticationPage.mdx?raw"),
);
const TenantsPage = lazyMarkdown(import("./pages/core/TenantsPage.mdx?raw"));
const ProjectsDashboardPage = lazyMarkdown(
  import("./pages/projects/ProjectsDashboardPage.mdx?raw"),
);
const TasksPage = lazyMarkdown(import("./pages/projects/TasksPage.mdx?raw"));
const DailyReportsPage = lazyMarkdown(
  import("./pages/field-ops/DailyReportsPage.mdx?raw"),
);
const PhotosPage = lazyMarkdown(import("./pages/field-ops/PhotosPage.mdx?raw"));
const PermitsPage = lazyMarkdown(
  import("./pages/field-ops/PermitsPage.mdx?raw"),
);
const LaborManagementPage = lazyMarkdown(
  import("./pages/labor/ManagementPage.mdx?raw"),
);
const SubcontractorsPage = lazyMarkdown(
  import("./pages/labor/SubcontractorsPage.mdx?raw"),
);
const BudgetPage = lazyMarkdown(import("./pages/finance/BudgetPage.mdx?raw"));
const ExpensesPage = lazyMarkdown(
  import("./pages/finance/ExpensesPage.mdx?raw"),
);
const ChangeOrdersPage = lazyMarkdown(
  import("./pages/finance/ChangeOrdersPage.mdx?raw"),
);
const DocManagementPage = lazyMarkdown(
  import("./pages/documents/ManagementPage.mdx?raw"),
);
const RFIsPage = lazyMarkdown(import("./pages/documents/RFIsPage.mdx?raw"));
const SubmittalsPage = lazyMarkdown(
  import("./pages/documents/SubmittalsPage.mdx?raw"),
);
const SafetyIntelligencePage = lazyMarkdown(
  import("./pages/safety/IntelligencePage.mdx?raw"),
);
const CompliancePage = lazyMarkdown(
  import("./pages/safety/CompliancePage.mdx?raw"),
);
const BimPage = lazyMarkdown(import("./pages/engineering/BimPage.mdx?raw"));
const ReportsPage = lazyMarkdown(
  import("./pages/engineering/ReportsPage.mdx?raw"),
);

// Phase 4 Additions
const SettingsIntegrationPage = lazyMarkdown(
  import("./pages/core/SettingsIntegrationPage.mdx?raw"),
);
const AuditActivityPage = lazyMarkdown(
  import("./pages/core/AuditActivityPage.mdx?raw"),
);
const NotificationsPage = lazyMarkdown(
  import("./pages/core/NotificationsPage.mdx?raw"),
);
const DirectoryCommunicationsPage = lazyMarkdown(
  import("./pages/projects/DirectoryCommunicationsPage.mdx?raw"),
);
const InspectionsQualityPage = lazyMarkdown(
  import("./pages/field-ops/InspectionsQualityPage.mdx?raw"),
);
const WeatherCalendarPage = lazyMarkdown(
  import("./pages/field-ops/WeatherCalendarPage.mdx?raw"),
);
const UtilityLocatesPage = lazyMarkdown(
  import("./pages/field-ops/UtilityLocatesPage.mdx?raw"),
);
const EquipmentFleetPage = lazyMarkdown(
  import("./pages/equipment/EquipmentFleetPage.mdx?raw"),
);
const ToolCribPage = lazyMarkdown(
  import("./pages/equipment/ToolCribPage.mdx?raw"),
);
const InventoryMaterialsPage = lazyMarkdown(
  import("./pages/equipment/InventoryMaterialsPage.mdx?raw"),
);
const SiteLogisticsWastePage = lazyMarkdown(
  import("./pages/equipment/SiteLogisticsWastePage.mdx?raw"),
);
const VendorManagementPage = lazyMarkdown(
  import("./pages/procurement/VendorManagementPage.mdx?raw"),
);
const PurchaseOrdersPage = lazyMarkdown(
  import("./pages/procurement/PurchaseOrdersPage.mdx?raw"),
);
const ExternalPortalsPage = lazyMarkdown(
  import("./pages/portals/ExternalPortalsPage.mdx?raw"),
);
const RetainageCheckRunsPage = lazyMarkdown(
  import("./pages/finance/RetainageCheckRunsPage.mdx?raw"),
);
const PerDiemPage = lazyMarkdown(import("./pages/finance/PerDiemPage.mdx?raw"));
const CertificationsTalksPage = lazyMarkdown(
  import("./pages/safety/CertificationsTalksPage.mdx?raw"),
);

// Wrapper to apply tailwind typography styles to raw MDX output
function MDXWrapper({ children }: { children: React.ReactNode }) {
  const { theme } = useOutletContext<{ theme: "light" | "dark" }>();
  return (
    <div
      className={`prose max-w-3xl mx-auto transition-colors duration-200 prose-headings:font-semibold prose-headings:tracking-tight prose-h1:text-4xl prose-h2:text-2xl prose-h2:mt-10 prose-h2:mb-4 prose-h2:border-b prose-h2:pb-2 prose-h3:text-xl prose-h3:mt-8 prose-h3:mb-3 prose-li:leading-relaxed prose-h2:scroll-mt-20 prose-h3:scroll-mt-20 prose-a:no-underline hover:prose-a:underline ${
        theme === "dark"
          ? "prose-invert prose-headings:text-white prose-h2:border-slate-800 prose-p:text-slate-300 prose-a:text-emerald-400 hover:prose-a:text-emerald-300 prose-strong:text-white prose-li:text-slate-300"
          : "prose-slate prose-headings:text-slate-900 prose-h2:border-slate-100 prose-p:text-slate-600 prose-a:text-emerald-600 hover:prose-a:text-emerald-700 prose-strong:text-slate-900 prose-li:text-slate-600"
      }`}
    >
      <Suspense
        fallback={
          <div className="flex justify-center p-24">
            <LoadingSpinner />
          </div>
        }
      >
        {children}
      </Suspense>
    </div>
  );
}

function DocsHome() {
  const { theme } = useOutletContext<{ theme: "light" | "dark" }>();
  return (
    <div className="max-w-4xl mx-auto">
      {/* Hero Header */}
      <div
        className={`relative mb-16 pb-12 border-b overflow-hidden transition-colors ${
          theme === "dark" ? "border-slate-800" : "border-slate-200/60"
        }`}
      >
        <div className="relative z-10 space-y-4">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold transition-colors ${
              theme === "dark"
                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                : "bg-emerald-50 border-emerald-100 text-emerald-700"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Pillar Documentation Portal
          </div>
          <h1
            className={`text-4xl sm:text-5xl font-extrabold tracking-tight leading-none transition-colors ${
              theme === "dark" ? "text-white" : "text-slate-900"
            }`}
          >
            Welcome to Pillar Docs
          </h1>
          <p
            className={`text-lg leading-relaxed max-w-2xl font-normal transition-colors ${
              theme === "dark" ? "text-slate-400" : "text-slate-500"
            }`}
          >
            Master the construction, labor, financial, and safety workflows
            inside Pillar. Use our interactive guides and domain explanations to
            streamline your project lifecycle.
          </p>

          {/* Large Hero Search bar mockup */}
          <div className="max-w-xl pt-4">
            <div className="relative group">
              <Search className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 group-hover:text-slate-500 transition-colors" />
              <input
                type="text"
                placeholder="Search documentation, API endpoints, guides..."
                disabled
                className={`w-full pl-12 pr-4 py-3 border rounded-xl shadow-sm text-sm cursor-default select-none focus:outline-none transition-colors ${
                  theme === "dark"
                    ? "bg-[#070708] border-slate-800 text-slate-500"
                    : "bg-white border-slate-200 text-slate-450"
                }`}
              />
              <div className="absolute right-4 top-3.5 flex items-center gap-1">
                <kbd
                  className={`border px-1.5 py-0.5 rounded text-[10px] shadow-sm font-sans font-medium transition-colors ${
                    theme === "dark"
                      ? "bg-slate-900 border-slate-800 text-slate-600"
                      : "bg-slate-50 border-slate-200 text-slate-400"
                  }`}
                >
                  Ctrl
                </kbd>
                <kbd
                  className={`border px-1.5 py-0.5 rounded text-[10px] shadow-sm font-sans font-medium transition-colors ${
                    theme === "dark"
                      ? "bg-slate-900 border-slate-800 text-slate-600"
                      : "bg-slate-50 border-slate-200 text-slate-400"
                  }`}
                >
                  K
                </kbd>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Guides Grid */}
      <div className="space-y-10">
        <div>
          <h2
            className={`text-xl font-bold mb-6 tracking-tight flex items-center gap-2 transition-colors ${
              theme === "dark" ? "text-white" : "text-slate-900"
            }`}
          >
            <span>Explore by Module</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Core & Admin */}
            <Link
              to="/docs/core/authentication"
              className={`p-6 border rounded-2xl transition-all duration-300 group flex flex-col justify-between ${
                theme === "dark"
                  ? "bg-[#070708] border-slate-800 hover:border-emerald-500/20 text-slate-250 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
                  : "bg-white border-slate-200/80 hover:border-emerald-500/30 text-slate-800 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
              }`}
            >
              <div>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 border transition-colors ${
                    theme === "dark"
                      ? "bg-blue-500/10 border-blue-500/20 text-blue-400"
                      : "bg-blue-50 border-blue-100 text-blue-600"
                  }`}
                >
                  <Settings className="w-5 h-5" />
                </div>
                <h3
                  className={`text-base font-bold mb-2 transition-colors ${theme === "dark" ? "text-white" : "text-slate-900"}`}
                >
                  Core & Administration
                </h3>
                <p
                  className={`text-[13.5px] leading-relaxed mb-4 transition-colors ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}
                >
                  Set up user profiles, configure organization tenants, connect
                  API integrations, and manage audit logs.
                </p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-500 mt-2">
                <span>View core documentation</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            {/* Field Operations */}
            <Link
              to="/docs/field-ops/daily-reports"
              className={`p-6 border rounded-2xl transition-all duration-300 group flex flex-col justify-between ${
                theme === "dark"
                  ? "bg-[#070708] border-slate-800 hover:border-emerald-500/20 text-slate-250 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
                  : "bg-white border-slate-200/80 hover:border-emerald-500/30 text-slate-800 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
              }`}
            >
              <div>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 border transition-colors ${
                    theme === "dark"
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                      : "bg-emerald-50 border-emerald-100 text-emerald-600"
                  }`}
                >
                  <Wrench className="w-5 h-5" />
                </div>
                <h3
                  className={`text-base font-bold mb-2 transition-colors ${theme === "dark" ? "text-white" : "text-slate-900"}`}
                >
                  Field Operations
                </h3>
                <p
                  className={`text-[13.5px] leading-relaxed mb-4 transition-colors ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}
                >
                  Log daily construction logs, capture site photos, obtain
                  permits, schedule tasks, and track weather delays.
                </p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-500 mt-2">
                <span>View field ops guides</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            {/* Financial & ERP */}
            <Link
              to="/docs/finance/budget"
              className={`p-6 border rounded-2xl transition-all duration-300 group flex flex-col justify-between ${
                theme === "dark"
                  ? "bg-[#070708] border-slate-800 hover:border-emerald-500/20 text-slate-250 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
                  : "bg-white border-slate-200/80 hover:border-emerald-500/30 text-slate-800 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
              }`}
            >
              <div>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 border transition-colors ${
                    theme === "dark"
                      ? "bg-amber-500/10 border-amber-500/20 text-amber-400"
                      : "bg-amber-50 border-amber-100 text-amber-600"
                  }`}
                >
                  <Wallet className="w-5 h-5" />
                </div>
                <h3
                  className={`text-base font-bold mb-2 transition-colors ${theme === "dark" ? "text-white" : "text-slate-900"}`}
                >
                  Financials & ERP Sync
                </h3>
                <p
                  className={`text-[13.5px] leading-relaxed mb-4 transition-colors ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}
                >
                  Manage construction project budgets, issue change orders,
                  track subcontractor expenses, and configure check runs.
                </p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-500 mt-2">
                <span>View financial guides</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            {/* Document Control */}
            <Link
              to="/docs/documents/management"
              className={`p-6 border rounded-2xl transition-all duration-300 group flex flex-col justify-between ${
                theme === "dark"
                  ? "bg-[#070708] border-slate-800 hover:border-emerald-500/20 text-slate-250 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
                  : "bg-white border-slate-200/80 hover:border-emerald-500/30 text-slate-800 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
              }`}
            >
              <div>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 border transition-colors ${
                    theme === "dark"
                      ? "bg-violet-500/10 border-violet-500/20 text-violet-400"
                      : "bg-violet-50 border-violet-100 text-violet-600"
                  }`}
                >
                  <FolderOpen className="w-5 h-5" />
                </div>
                <h3
                  className={`text-base font-bold mb-2 transition-colors ${theme === "dark" ? "text-white" : "text-slate-900"}`}
                >
                  Document Control
                </h3>
                <p
                  className={`text-[13.5px] leading-relaxed mb-4 transition-colors ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}
                >
                  Route RFIs, manage shop drawings/submittals, upload plans, and
                  track version history in the central doc crib.
                </p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-500 mt-2">
                <span>View document guides</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            {/* Safety & Compliance */}
            <Link
              to="/docs/safety/intelligence"
              className={`p-6 border rounded-2xl transition-all duration-300 group flex flex-col justify-between ${
                theme === "dark"
                  ? "bg-[#070708] border-slate-800 hover:border-emerald-500/20 text-slate-250 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
                  : "bg-white border-slate-200/80 hover:border-emerald-500/30 text-slate-800 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
              }`}
            >
              <div>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 border transition-colors ${
                    theme === "dark"
                      ? "bg-rose-500/10 border-rose-500/20 text-rose-400"
                      : "bg-rose-50 border-rose-100 text-rose-600"
                  }`}
                >
                  <Shield className="w-5 h-5" />
                </div>
                <h3
                  className={`text-base font-bold mb-2 transition-colors ${theme === "dark" ? "text-white" : "text-slate-900"}`}
                >
                  Safety Intelligence
                </h3>
                <p
                  className={`text-[13.5px] leading-relaxed mb-4 transition-colors ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}
                >
                  Monitor incident ratios, manage worker safety certifications,
                  assign toolbox talks, and audit active compliance.
                </p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-500 mt-2">
                <span>View safety guides</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            {/* Equipment & Fleet */}
            <Link
              to="/docs/equipment/fleet"
              className={`p-6 border rounded-2xl transition-all duration-300 group flex flex-col justify-between ${
                theme === "dark"
                  ? "bg-[#070708] border-slate-800 hover:border-emerald-500/20 text-slate-250 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
                  : "bg-white border-slate-200/80 hover:border-emerald-500/30 text-slate-800 hover:shadow-xl hover:shadow-emerald-500/5 hover:-translate-y-0.5"
              }`}
            >
              <div>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 border transition-colors ${
                    theme === "dark"
                      ? "bg-teal-500/10 border-teal-500/20 text-teal-400"
                      : "bg-teal-50 border-teal-100 text-teal-600"
                  }`}
                >
                  <HardHat className="w-5 h-5" />
                </div>
                <h3
                  className={`text-base font-bold mb-2 transition-colors ${theme === "dark" ? "text-white" : "text-slate-900"}`}
                >
                  Equipment & Tools
                </h3>
                <p
                  className={`text-[13.5px] leading-relaxed mb-4 transition-colors ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}
                >
                  Track heavy machinery, log vehicle mileage, coordinate site
                  tooling distribution, and handle site logistics.
                </p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-500 mt-2">
                <span>View fleet & tool guides</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DocsRouter() {
  return (
    <Routes>
      <Route element={<DocsLayout />}>
        <Route index element={<DocsHome />} />

        {/* Core & Administration */}
        <Route
          path="core/authentication"
          element={
            <MDXWrapper>
              <AuthenticationPage />
            </MDXWrapper>
          }
        />
        <Route
          path="core/tenants"
          element={
            <MDXWrapper>
              <TenantsPage />
            </MDXWrapper>
          }
        />
        <Route
          path="core/settings"
          element={
            <MDXWrapper>
              <SettingsIntegrationPage />
            </MDXWrapper>
          }
        />
        <Route
          path="core/activity"
          element={
            <MDXWrapper>
              <AuditActivityPage />
            </MDXWrapper>
          }
        />
        <Route
          path="core/notifications"
          element={
            <MDXWrapper>
              <NotificationsPage />
            </MDXWrapper>
          }
        />

        {/* Project Management */}
        <Route
          path="projects/dashboard"
          element={
            <MDXWrapper>
              <ProjectsDashboardPage />
            </MDXWrapper>
          }
        />
        <Route
          path="projects/tasks"
          element={
            <MDXWrapper>
              <TasksPage />
            </MDXWrapper>
          }
        />
        <Route
          path="projects/directory"
          element={
            <MDXWrapper>
              <DirectoryCommunicationsPage />
            </MDXWrapper>
          }
        />

        {/* Field Operations */}
        <Route
          path="field-ops/daily-reports"
          element={
            <MDXWrapper>
              <DailyReportsPage />
            </MDXWrapper>
          }
        />
        <Route
          path="field-ops/photos"
          element={
            <MDXWrapper>
              <PhotosPage />
            </MDXWrapper>
          }
        />
        <Route
          path="field-ops/permits"
          element={
            <MDXWrapper>
              <PermitsPage />
            </MDXWrapper>
          }
        />
        <Route
          path="field-ops/inspections"
          element={
            <MDXWrapper>
              <InspectionsQualityPage />
            </MDXWrapper>
          }
        />
        <Route
          path="field-ops/weather"
          element={
            <MDXWrapper>
              <WeatherCalendarPage />
            </MDXWrapper>
          }
        />
        <Route
          path="field-ops/utilities"
          element={
            <MDXWrapper>
              <UtilityLocatesPage />
            </MDXWrapper>
          }
        />

        {/* Equipment & Inventory */}
        <Route
          path="equipment/fleet"
          element={
            <MDXWrapper>
              <EquipmentFleetPage />
            </MDXWrapper>
          }
        />
        <Route
          path="equipment/tools"
          element={
            <MDXWrapper>
              <ToolCribPage />
            </MDXWrapper>
          }
        />
        <Route
          path="equipment/inventory"
          element={
            <MDXWrapper>
              <InventoryMaterialsPage />
            </MDXWrapper>
          }
        />
        <Route
          path="equipment/logistics"
          element={
            <MDXWrapper>
              <SiteLogisticsWastePage />
            </MDXWrapper>
          }
        />

        {/* Labor & Workforce */}
        <Route
          path="labor/management"
          element={
            <MDXWrapper>
              <LaborManagementPage />
            </MDXWrapper>
          }
        />
        <Route
          path="labor/subcontractors"
          element={
            <MDXWrapper>
              <SubcontractorsPage />
            </MDXWrapper>
          }
        />

        {/* Procurement & Portals */}
        <Route
          path="procurement/vendors"
          element={
            <MDXWrapper>
              <VendorManagementPage />
            </MDXWrapper>
          }
        />
        <Route
          path="procurement/purchase-orders"
          element={
            <MDXWrapper>
              <PurchaseOrdersPage />
            </MDXWrapper>
          }
        />
        <Route
          path="portals/external"
          element={
            <MDXWrapper>
              <ExternalPortalsPage />
            </MDXWrapper>
          }
        />

        {/* Financial & ERP */}
        <Route
          path="finance/budget"
          element={
            <MDXWrapper>
              <BudgetPage />
            </MDXWrapper>
          }
        />
        <Route
          path="finance/expenses"
          element={
            <MDXWrapper>
              <ExpensesPage />
            </MDXWrapper>
          }
        />
        <Route
          path="finance/change-orders"
          element={
            <MDXWrapper>
              <ChangeOrdersPage />
            </MDXWrapper>
          }
        />
        <Route
          path="finance/retainage"
          element={
            <MDXWrapper>
              <RetainageCheckRunsPage />
            </MDXWrapper>
          }
        />
        <Route
          path="finance/per-diem"
          element={
            <MDXWrapper>
              <PerDiemPage />
            </MDXWrapper>
          }
        />

        {/* Document Control */}
        <Route
          path="documents/management"
          element={
            <MDXWrapper>
              <DocManagementPage />
            </MDXWrapper>
          }
        />
        <Route
          path="documents/rfis"
          element={
            <MDXWrapper>
              <RFIsPage />
            </MDXWrapper>
          }
        />
        <Route
          path="documents/submittals"
          element={
            <MDXWrapper>
              <SubmittalsPage />
            </MDXWrapper>
          }
        />

        {/* Safety & Compliance */}
        <Route
          path="safety/intelligence"
          element={
            <MDXWrapper>
              <SafetyIntelligencePage />
            </MDXWrapper>
          }
        />
        <Route
          path="safety/compliance"
          element={
            <MDXWrapper>
              <CompliancePage />
            </MDXWrapper>
          }
        />
        <Route
          path="safety/certifications"
          element={
            <MDXWrapper>
              <CertificationsTalksPage />
            </MDXWrapper>
          }
        />

        {/* Engineering & Analytics */}
        <Route
          path="engineering/bim"
          element={
            <MDXWrapper>
              <BimPage />
            </MDXWrapper>
          }
        />
        <Route
          path="engineering/reports"
          element={
            <MDXWrapper>
              <ReportsPage />
            </MDXWrapper>
          }
        />

        {/* Catch-all */}
        <Route path="*" element={<DocsHome />} />
      </Route>
    </Routes>
  );
}
