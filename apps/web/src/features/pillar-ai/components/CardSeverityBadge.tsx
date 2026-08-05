import type { IntelligenceCardSeverity } from "@pillar/shared";
import {
  AlertTriangle,
  AlertOctagon,
  Info,
  ShieldAlert,
  Shield,
} from "lucide-react";

interface CardSeverityBadgeProps {
  severity: IntelligenceCardSeverity | string;
  showIcon?: boolean;
}

export function CardSeverityBadge({
  severity,
  showIcon = true,
}: CardSeverityBadgeProps) {
  const getBadgeStyle = (sev: string) => {
    switch (sev.toLowerCase()) {
      case "critical":
        return {
          bg: "bg-red-500/10 text-red-400 border-red-500/30",
          icon: AlertOctagon,
          label: "Critical",
        };
      case "high":
        return {
          bg: "bg-amber-500/10 text-amber-400 border-amber-500/30",
          icon: AlertTriangle,
          label: "High Severity",
        };
      case "medium":
        return {
          bg: "bg-yellow-500/10 text-yellow-400 border-yellow-500/30",
          icon: ShieldAlert,
          label: "Medium Severity",
        };
      case "low":
        return {
          bg: "bg-blue-500/10 text-blue-400 border-blue-500/30",
          icon: Shield,
          label: "Low Severity",
        };
      case "info":
      default:
        return {
          bg: "bg-zinc-500/10 text-zinc-400 border-zinc-500/30",
          icon: Info,
          label: "Informational",
        };
    }
  };

  const style = getBadgeStyle(severity);
  const Icon = style.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${style.bg}`}
    >
      {showIcon && <Icon className="h-3 w-3 shrink-0" strokeWidth={2} />}
      <span>{style.label}</span>
    </span>
  );
}
