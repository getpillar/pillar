import type { PaymentApplicationStatus } from "@pillar/shared";

export const PAYMENT_APPLICATION_TRANSITIONS: Record<
  PaymentApplicationStatus,
  readonly PaymentApplicationStatus[]
> = {
  draft: ["submitted"],
  submitted: ["approved", "rejected", "draft"],
  approved: ["paid"],
  rejected: ["draft", "submitted"],
  paid: [],
} as const;

export interface TransitionValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Checks if a transition between payment application statuses is permitted by the state machine.
 */
export const isValidPaymentApplicationTransition = (
  currentStatus: string,
  nextStatus: string,
): boolean => {
  if (currentStatus === nextStatus) {
    return true;
  }

  const allowed =
    PAYMENT_APPLICATION_TRANSITIONS[currentStatus as PaymentApplicationStatus];

  if (!allowed) {
    return false;
  }

  return allowed.includes(nextStatus as PaymentApplicationStatus);
};

/**
 * Validates a transition and returns a descriptive error message if invalid.
 */
export const validatePaymentApplicationTransition = (
  currentStatus: string,
  nextStatus: string,
): TransitionValidationResult => {
  if (currentStatus === nextStatus) {
    return { valid: true };
  }

  const allowed =
    PAYMENT_APPLICATION_TRANSITIONS[currentStatus as PaymentApplicationStatus];

  if (!allowed) {
    return {
      valid: false,
      error: `Unknown current status '${currentStatus}'.`,
    };
  }

  if (!allowed.includes(nextStatus as PaymentApplicationStatus)) {
    const allowedText =
      allowed.length > 0
        ? allowed.map((s) => `'${s}'`).join(", ")
        : "none (terminal state)";
    return {
      valid: false,
      error: `Cannot transition payment application from '${currentStatus}' to '${nextStatus}'. Allowed transitions from '${currentStatus}' are: ${allowedText}.`,
    };
  }

  return { valid: true };
};
