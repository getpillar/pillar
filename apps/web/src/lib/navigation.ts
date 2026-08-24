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
} from "lucide-react";

export const navGroups = [
  {
    label: "Operations",
    id: "ops",
    items: [
      { to: "/dashboard", icon: LayoutDashboard, label: "Overview" },
      { to: "/projects", icon: FolderKanban, label: "Projects" },
      { to: "/tasks", icon: Layers, label: "Tasks & WBS" },
      { to: "/pillar-ai/cards", icon: Sparkles, label: "PillarAI Feed" },
      { to: "/daily-reports", icon: FileText, label: "Daily Reports" },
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
      { to: "/equipment", icon: HardHat, label: "Equipment" },
      { to: "/documents", icon: FolderOpen, label: "Documents" },
    ],
  },
  {
    label: "System",
    id: "system",
    items: [
      { to: "/pillar-ai/runs", icon: Activity, label: "AI Run Logs" },
      { to: "/settings/team", icon: Users, label: "Team Settings" },
      { to: "/settings", icon: Settings, label: "General Settings" },
    ],
  },
];
