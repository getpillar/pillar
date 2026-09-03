import type { ExpenseStatus } from "@pillar/shared";

/**
 * Valid state transitions for Expenses.
 * - 'pending': Can transition to 'approved' or 'rejected'.
 * - 'approved': Terminal status; cannot be transitioned or modified directly.
 * - 'rejected': Can be reopened back to 'pending' if revised, or remain rejected.
 */
export const EXPENSE_STATUS_TRANSITIONS: Record<
  ExpenseStatus,
  readonly ExpenseStatus[]
> = {
  pending: ["approved", "rejected"],
  approved: [],
  rejected: ["pending"],
} as const;

export interface ExpenseTransitionResult {
  valid: boolean;
  error?: string;
}

/**
 * Checks if a transition between expense statuses is permitted by the state machine.
 */
export const isValidExpenseTransition = (
  currentStatus: string,
  nextStatus: string,
): boolean => {
  const allowed = EXPENSE_STATUS_TRANSITIONS[currentStatus as ExpenseStatus];

  if (!allowed) {
    return false;
  }

  return allowed.includes(nextStatus as ExpenseStatus);
};

/**
 * Validates a transition and returns a descriptive error message if invalid.
 */
export const validateExpenseTransition = (
  currentStatus: string,
  nextStatus: string,
): ExpenseTransitionResult => {
  if (currentStatus === "approved") {
    return {
      valid: false,
      error: `Expense is already approved and cannot be transitioned to '${nextStatus}'.`,
    };
  }

  if (currentStatus === "rejected" && nextStatus === "rejected") {
    return {
      valid: false,
      error: "Expense is already rejected.",
    };
  }

  if (currentStatus === "pending" && nextStatus === "pending") {
    return {
      valid: false,
      error: "Expense is already in pending status.",
    };
  }

  const allowed = EXPENSE_STATUS_TRANSITIONS[currentStatus as ExpenseStatus];

  if (!allowed) {
    return {
      valid: false,
      error: `Unknown current expense status '${currentStatus}'.`,
    };
  }

  if (!allowed.includes(nextStatus as ExpenseStatus)) {
    if (currentStatus === "rejected" && nextStatus === "approved") {
      return {
        valid: false,
        error:
          "Cannot approve a rejected expense directly. It must be resubmitted to pending first.",
      };
    }
    return {
      valid: false,
      error: `Transition from '${currentStatus}' to '${nextStatus}' is not allowed.`,
    };
  }

  return { valid: true };
};

/**
 * Financial integrity check: Only pending expenses can have their amounts or details edited.
 * Approved or rejected expenses are locked against mutation.
 * Defaults to true if status is omitted (e.g. mock data or uninitialized records).
 */
export const isExpenseEditable = (status?: string | null): boolean => {
  return !status || status === "pending";
};
