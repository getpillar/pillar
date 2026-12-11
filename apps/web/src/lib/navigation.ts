import {
  LayoutDashboard,
  FolderKanban,
  Layers,
  Users,
  Settings,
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
  Trophy,
  Sparkles,
  Activity,
  BookOpen,
  TrendingUp,
  Building2,
  DollarSign,
  Box,
  ClipboardCheck,
  Award,
  FileSpreadsheet,
  History,
  KeyRound,
} from "lucide-react";

import { featureFlags } from "@/lib/feature-flags";

export const navGroups = [
  {
    label: "Operations",
    id: "ops",
    items: [
      { to: "/dashboard", icon: LayoutDashboard, label: "Overview" },
      { to: "/projects", icon: FolderKanban, label: "Projects" },
      { to: "/tasks", icon: Layers, label: "Tasks & WBS" },
      { to: "/properties", icon: Building2, label: "Properties" },
      ...(featureFlags.bimViewerEnabled
        ? [{ to: "/bim", icon: Box, label: "BIM Viewer" }]
        : []),
      { to: "/pillar-ai/cards", icon: Sparkles, label: "PillarAI Feed" },
      { to: "/daily-reports", icon: FileText, label: "Daily Reports" },
      { to: "/owner-reports", icon: Building2, label: "Owner Reports" },
      { to: "/safety-incidents", icon: ShieldAlert, label: "Safety Alerts" },
      { to: "/activity", icon: Clock, label: "Activity Logs" },
      { to: "/notifications", icon: Bell, label: "Notifications" },
    ],
  },
  {
    label: "Sales & CRM",
    id: "sales",
    items: [{ to: "/crm/leads", icon: Users, label: "CRM Pipeline" }],
  },
  {
    label: "Supply Chain",
    id: "supply",
    items: [
      { to: "/subcontractors", icon: Briefcase, label: "Contractors" },
      { to: "/workers", icon: Users, label: "Workers" },
      { to: "/vendors", icon: Store, label: "Vendors" },
      { to: "/vendor-risk", icon: ShieldCheck, label: "Vendor Risk" },
      {
        to: "/capacity-planner",
        icon: CalendarClock,
        label: "Capacity Planner",
      },
      { to: "/subcontractor-analytics", icon: Trophy, label: "Leaderboard" },
    ],
  },
  {
    label: "Assets & Finance",
    id: "assets",
    items: [
      { to: "/expenses", icon: Receipt, label: "Expenses" },
      { to: "/budget-analytics", icon: BarChart3, label: "Budget Analytics" },
      { to: "/analytics/evm", icon: TrendingUp, label: "Earned Value (EVM)" },
      { to: "/finance/ledger", icon: BookOpen, label: "Financial Ledger" },
      { to: "/finance/cash-flow", icon: DollarSign, label: "Cash Flow" },
      {
        to: "/finance/consolidation",
        icon: Building2,
        label: "Consolidation & FX",
      },
      {
        to: "/finance/tax-approvals",
        icon: ShieldCheck,
        label: "Tax & Approvals",
      },
      { to: "/equipment", icon: HardHat, label: "Equipment" },
      { to: "/documents", icon: FolderOpen, label: "Documents" },
      {
        to: "/documents/bottlenecks",
        icon: Clock,
        label: "Approval Bottlenecks",
      },
    ],
  },
  {
    label: "Compliance & Safety",
    id: "compliance",
    items: [
      {
        to: "/compliance",
        icon: ClipboardCheck,
        label: "Compliance Dashboard",
      },
      {
        to: "/worker-certifications",
        icon: Award,
        label: "Worker Certifications",
      },
      {
        to: "/insurance-certificates",
        icon: FileSpreadsheet,
        label: "Insurance Certificates",
      },
      {
        to: "/safety-intelligence",
        icon: ShieldAlert,
        label: "Safety Intelligence",
      },
      { to: "/audit-logs", icon: History, label: "Audit Logs" },
    ],
  },
  {
    label: "System",
    id: "system",
    items: [
      { to: "/pillar-ai/runs", icon: Activity, label: "AI Run Logs" },
      { to: "/settings/team", icon: Users, label: "Team Settings" },
      { to: "/settings/sso", icon: KeyRound, label: "Enterprise SSO" },
      { to: "/settings", icon: Settings, label: "General Settings" },
    ],
  },
];
