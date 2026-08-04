import { describe, it, expect } from "vitest";
import {
  classifyMutation,
  assessEventSeverity,
} from "../domain/event-classifier.rules.js";

describe("Domain Event Classifier & Severity Rules", () => {
  it("should classify overdue RFIs using dateRequired schema field", () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const payload = {
      id: "rfi_123",
      rfiNumber: "PROJ-RFI-001",
      subject: "Foundation Structural Detail",
      status: "open",
      dateRequired: yesterday,
    };

    const classified = classifyMutation("RFI", "update", null, payload);
    expect(classified).toBe("RFI_OVERDUE");
  });

  it("should not classify closed or answered RFIs as overdue even if past dateRequired", () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const payload = {
      id: "rfi_124",
      status: "closed",
      dateRequired: yesterday,
    };

    const classified = classifyMutation("RFI", "update", null, payload);
    expect(classified).toBeNull();
  });

  it("should classify task delay status correctly", () => {
    const payload = {
      id: "task_1",
      status: "delayed",
      priority: "high",
    };

    const classified = classifyMutation("Task", "update", null, payload);
    expect(classified).toBe("TASK_DELAYED");

    const severity = assessEventSeverity("TASK_DELAYED", payload);
    expect(severity).toBe("high");
  });

  it("should classify budget overruns", () => {
    const payload = {
      id: "item_1",
      estimatedCost: 10000,
      actualCost: 15000,
      status: "over_budget",
    };

    const classified = classifyMutation("BudgetItem", "update", null, payload);
    expect(classified).toBe("BUDGET_OVERRUN");

    const severity = assessEventSeverity("BUDGET_OVERRUN", payload);
    expect(severity).toBe("critical"); // 50% overrun > 20%
  });
});
