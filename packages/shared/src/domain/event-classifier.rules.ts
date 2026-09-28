import type {
  DomainEventType,
  IntelligenceCardSeverity,
} from "../types/pillar-ai.types.js";

export function classifyMutation(
  model: string,
  operation: string,
  oldData?: Record<string, unknown> | null,
  newData?: Record<string, unknown> | null,
): DomainEventType | null {
  if (!["create", "update"].includes(operation.toLowerCase())) {
    return null;
  }

  const data = newData || oldData || {};

  switch (model) {
    case "Task": {
      const status = (data.status as string) || "";
      if (["delayed", "blocked"].includes(status)) {
        return "TASK_DELAYED";
      }
      if (oldData && newData) {
        const oldDue = oldData.dueDate
          ? new Date(oldData.dueDate as string).getTime()
          : 0;
        const newDue = newData.dueDate
          ? new Date(newData.dueDate as string).getTime()
          : 0;
        if (newDue > oldDue && oldDue > 0) {
          return "TASK_DELAYED";
        }
      }
      return null;
    }
    case "PurchaseOrder": {
      const status = (data.status as string) || "";
      if (["delayed", "backordered", "cancelled"].includes(status)) {
        return "PO_STATUS_CHANGED";
      }
      if (oldData && newData) {
        const oldDeliv = oldData.expectedDelivery
          ? new Date(oldData.expectedDelivery as string).getTime()
          : 0;
        const newDeliv = newData.expectedDelivery
          ? new Date(newData.expectedDelivery as string).getTime()
          : 0;
        if (newDeliv > oldDeliv && oldDeliv > 0) {
          return "PO_STATUS_CHANGED";
        }
      }
      return null;
    }
    case "BudgetItem": {
      const actual = Number(data.actualCost || data.spentCost || 0);
      const estimated = Number(data.estimatedCost || data.budgetedCost || 0);
      const status = (data.status as string) || "";
      if (status === "over_budget" || (estimated > 0 && actual > estimated)) {
        return "BUDGET_OVERRUN";
      }
      return null;
    }
    case "RFI": {
      const status = (data.status as string) || "";
      const dateRequired = data.dateRequired
        ? new Date(data.dateRequired as string)
        : null;
      const now = new Date();
      if (
        dateRequired &&
        dateRequired < now &&
        !["closed", "void", "answered"].includes(status)
      ) {
        return "RFI_OVERDUE";
      }
      return null;
    }
    case "SafetyIncident": {
      const severity = (data.severity as string) || "";
      if (["high", "critical", "severe"].includes(severity.toLowerCase())) {
        return "SAFETY_INCIDENT_REPORTED";
      }
      return null;
    }
    case "ChangeOrder": {
      const status = (data.status as string) || "";
      if (status === "approved") {
        return "CHANGE_ORDER_APPROVED";
      }
      return null;
    }
    case "Inspection": {
      const result = (data.result as string) || "";
      if (result === "failed") {
        return "INSPECTION_FAILED";
      }
      return null;
    }
    case "Permit": {
      const expiresAt = data.expiresAt
        ? new Date(data.expiresAt as string)
        : null;
      const now = new Date();
      const daysLeft = expiresAt
        ? Math.ceil(
            (expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
          )
        : 999;
      if (daysLeft <= 30) {
        return "PERMIT_EXPIRING";
      }
      return null;
    }
    default:
      return null;
  }
}

export function assessEventSeverity(
  eventType: DomainEventType,
  data: Record<string, unknown>,
): IntelligenceCardSeverity {
  switch (eventType) {
    case "SAFETY_INCIDENT_REPORTED":
      return "critical";
    case "BUDGET_OVERRUN": {
      const actual = Number(data.actualCost || 0);
      const estimated = Number(data.estimatedCost || 1);
      const overrunPct = ((actual - estimated) / estimated) * 100;
      if (overrunPct > 20) return "critical";
      if (overrunPct > 10) return "high";
      return "medium";
    }
    case "TASK_DELAYED": {
      const priority = (data.priority as string) || "medium";
      if (priority === "urgent" || priority === "high") return "high";
      return "medium";
    }
    case "PO_STATUS_CHANGED":
      return "high";
    case "CHANGE_ORDER_APPROVED": {
      const cost = Number(data.approvedCost || data.estimatedCost || 0);
      if (cost > 50000) return "high";
      return "medium";
    }
    case "RFI_OVERDUE":
    case "INSPECTION_FAILED":
      return "medium";
    case "PERMIT_EXPIRING":
      return "info";
    default:
      return "info";
  }
}
