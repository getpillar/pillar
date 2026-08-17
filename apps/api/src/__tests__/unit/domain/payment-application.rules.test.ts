import { describe, it, expect } from "vitest";
import {
  isValidPaymentApplicationTransition,
  validatePaymentApplicationTransition,
  PAYMENT_APPLICATION_TRANSITIONS,
} from "@/modules/finance/domain/payment-application.rules.js";

describe("Payment Application Rules - State Machine", () => {
  describe("PAYMENT_APPLICATION_TRANSITIONS table", () => {
    it("should define allowed transitions for each status", () => {
      expect(PAYMENT_APPLICATION_TRANSITIONS.draft).toEqual(["submitted"]);
      expect(PAYMENT_APPLICATION_TRANSITIONS.submitted).toEqual([
        "approved",
        "rejected",
        "draft",
      ]);
      expect(PAYMENT_APPLICATION_TRANSITIONS.approved).toEqual(["paid"]);
      expect(PAYMENT_APPLICATION_TRANSITIONS.rejected).toEqual([
        "draft",
        "submitted",
      ]);
      expect(PAYMENT_APPLICATION_TRANSITIONS.paid).toEqual([]);
    });
  });

  describe("isValidPaymentApplicationTransition", () => {
    it("should allow identical status transitions (idempotent)", () => {
      expect(isValidPaymentApplicationTransition("draft", "draft")).toBe(true);
      expect(
        isValidPaymentApplicationTransition("submitted", "submitted"),
      ).toBe(true);
      expect(isValidPaymentApplicationTransition("approved", "approved")).toBe(
        true,
      );
      expect(isValidPaymentApplicationTransition("paid", "paid")).toBe(true);
    });

    it("should allow valid forward flow: draft -> submitted -> approved -> paid", () => {
      expect(isValidPaymentApplicationTransition("draft", "submitted")).toBe(
        true,
      );
      expect(isValidPaymentApplicationTransition("submitted", "approved")).toBe(
        true,
      );
      expect(isValidPaymentApplicationTransition("approved", "paid")).toBe(
        true,
      );
    });

    it("should allow rejection flow: submitted -> rejected -> draft / submitted", () => {
      expect(isValidPaymentApplicationTransition("submitted", "rejected")).toBe(
        true,
      );
      expect(isValidPaymentApplicationTransition("rejected", "draft")).toBe(
        true,
      );
      expect(isValidPaymentApplicationTransition("rejected", "submitted")).toBe(
        true,
      );
    });

    it("should allow revision flow: submitted -> draft", () => {
      expect(isValidPaymentApplicationTransition("submitted", "draft")).toBe(
        true,
      );
    });

    it("should reject skipping steps (e.g., draft -> paid, draft -> approved)", () => {
      expect(isValidPaymentApplicationTransition("draft", "paid")).toBe(false);
      expect(isValidPaymentApplicationTransition("draft", "approved")).toBe(
        false,
      );
      expect(isValidPaymentApplicationTransition("draft", "rejected")).toBe(
        false,
      );
    });

    it("should reject invalid transitions from approved (e.g. approved -> draft)", () => {
      expect(isValidPaymentApplicationTransition("approved", "draft")).toBe(
        false,
      );
      expect(isValidPaymentApplicationTransition("approved", "submitted")).toBe(
        false,
      );
      expect(isValidPaymentApplicationTransition("approved", "rejected")).toBe(
        false,
      );
    });

    it("should reject transitions from terminal state paid", () => {
      expect(isValidPaymentApplicationTransition("paid", "draft")).toBe(false);
      expect(isValidPaymentApplicationTransition("paid", "submitted")).toBe(
        false,
      );
      expect(isValidPaymentApplicationTransition("paid", "approved")).toBe(
        false,
      );
      expect(isValidPaymentApplicationTransition("paid", "rejected")).toBe(
        false,
      );
    });

    it("should return false for unknown statuses", () => {
      expect(
        isValidPaymentApplicationTransition("invalid_status", "draft"),
      ).toBe(false);
      expect(
        isValidPaymentApplicationTransition("draft", "invalid_status"),
      ).toBe(false);
    });
  });

  describe("validatePaymentApplicationTransition", () => {
    it("should return valid: true for allowed transitions", () => {
      const result = validatePaymentApplicationTransition("draft", "submitted");
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("should return valid: false with descriptive message when skipping approval", () => {
      const result = validatePaymentApplicationTransition("draft", "paid");
      expect(result.valid).toBe(false);
      expect(result.error).toContain(
        "Cannot transition payment application from 'draft' to 'paid'",
      );
      expect(result.error).toContain("'submitted'");
    });

    it("should return valid: false with terminal state message when transitioning from paid", () => {
      const result = validatePaymentApplicationTransition("paid", "approved");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("terminal state");
    });

    it("should return valid: false for unknown status", () => {
      const result = validatePaymentApplicationTransition("foo", "bar");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Unknown current status");
    });
  });
});
