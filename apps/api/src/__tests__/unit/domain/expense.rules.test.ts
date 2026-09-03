import { describe, it, expect } from "vitest";
import {
  isValidExpenseTransition,
  validateExpenseTransition,
  isExpenseEditable,
  EXPENSE_STATUS_TRANSITIONS,
} from "@/modules/budget/domain/expense.rules.js";

describe("Expense Rules Domain State Machine", () => {
  describe("State Transition Matrix", () => {
    it("allows pending to transition to approved or rejected", () => {
      expect(EXPENSE_STATUS_TRANSITIONS.pending).toContain("approved");
      expect(EXPENSE_STATUS_TRANSITIONS.pending).toContain("rejected");
    });

    it("treats approved as terminal state", () => {
      expect(EXPENSE_STATUS_TRANSITIONS.approved).toHaveLength(0);
    });

    it("allows rejected to reopen back to pending", () => {
      expect(EXPENSE_STATUS_TRANSITIONS.rejected).toContain("pending");
    });
  });

  describe("isValidExpenseTransition", () => {
    it("permits pending -> approved", () => {
      expect(isValidExpenseTransition("pending", "approved")).toBe(true);
    });

    it("permits pending -> rejected", () => {
      expect(isValidExpenseTransition("pending", "rejected")).toBe(true);
    });

    it("disallows same-state transitions on terminal states", () => {
      expect(isValidExpenseTransition("approved", "approved")).toBe(false);
      expect(isValidExpenseTransition("rejected", "rejected")).toBe(false);
    });

    it("rejects approved -> pending", () => {
      expect(isValidExpenseTransition("approved", "pending")).toBe(false);
    });

    it("rejects approved -> rejected", () => {
      expect(isValidExpenseTransition("approved", "rejected")).toBe(false);
    });

    it("rejects rejected -> approved directly", () => {
      expect(isValidExpenseTransition("rejected", "approved")).toBe(false);
    });

    it("permits rejected -> pending (reopening)", () => {
      expect(isValidExpenseTransition("rejected", "pending")).toBe(true);
    });

    it("rejects unknown statuses", () => {
      expect(isValidExpenseTransition("unknown_state", "approved")).toBe(false);
      expect(isValidExpenseTransition("pending", "fake_status")).toBe(false);
    });
  });

  describe("validateExpenseTransition", () => {
    it("returns valid: true for valid transitions", () => {
      const result = validateExpenseTransition("pending", "approved");
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("returns descriptive error when transitioning from approved", () => {
      const result = validateExpenseTransition("approved", "rejected");
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/already approved/i);
    });

    it("returns descriptive error when approving a rejected expense directly", () => {
      const result = validateExpenseTransition("rejected", "approved");
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/resubmitted to pending/i);
    });

    it("handles unknown current status gracefully", () => {
      const result = validateExpenseTransition("invalid", "approved");
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/Unknown current expense status/i);
    });
  });

  describe("isExpenseEditable", () => {
    it("allows editing pending expenses", () => {
      expect(isExpenseEditable("pending")).toBe(true);
    });

    it("locks approved expenses against editing", () => {
      expect(isExpenseEditable("approved")).toBe(false);
    });

    it("locks rejected expenses against editing", () => {
      expect(isExpenseEditable("rejected")).toBe(false);
    });

    it("locks any unknown state", () => {
      expect(isExpenseEditable("other")).toBe(false);
    });
  });
});
