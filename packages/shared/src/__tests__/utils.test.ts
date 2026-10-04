import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  formatCurrency,
  formatDate,
  slugify,
  calculateProgress,
  formatFileSize,
  debounce,
  TTLCache,
} from "../utils.js";

describe("Shared Utils", () => {
  describe("formatCurrency", () => {
    it("should format USD correctly", () => {
      expect(formatCurrency(1234.56)).toBe("$1,234.56");
    });

    it("should format EUR correctly", () => {
      // The exact space character varies by Node version/OS, so we match the non-breaking space or regular space
      const result = formatCurrency(1234.56, "EUR", "de-DE");
      expect(result.replace(/\s/g, " ")).toBe("1.234,56 €");
    });

    it("should handle zero and negative numbers", () => {
      expect(formatCurrency(0)).toBe("$0.00");
      expect(formatCurrency(-1234.56)).toBe("-$1,234.56");
    });

    it("should handle large numbers", () => {
      expect(formatCurrency(1000000)).toBe("$1,000,000.00");
    });

    it("should handle string amounts and numeric parsing", () => {
      expect(formatCurrency("1234.56")).toBe("$1,234.56");
      expect(formatCurrency("0")).toBe("$0.00");
    });

    it("should handle null, undefined, and non-finite values safely", () => {
      expect(formatCurrency(null)).toBe("$0.00");
      expect(formatCurrency(undefined)).toBe("$0.00");
      expect(formatCurrency("invalid-number")).toBe("$0.00");
    });

    it("should respect custom Intl.NumberFormatOptions", () => {
      expect(
        formatCurrency(1234.56, "USD", "en-US", { maximumFractionDigits: 0 }),
      ).toBe("$1,235");
    });
  });

  describe("formatDate", () => {
    it("should format ISO string to localized date", () => {
      // We hardcode en-US to ensure test stability across different environments
      const formatted = formatDate("2024-01-15T00:00:00Z", "en-US");
      // Format might depend on timezone of test runner, but typically "Jan 15, 2024" or "Jan 14, 2024"
      expect(formatted).toMatch(/Jan 1[45], 2024/);
    });

    it("should format Date object", () => {
      const date = new Date("2024-12-25T12:00:00Z");
      expect(formatDate(date, "en-US")).toMatch(/Dec 25, 2024/);
    });
  });

  describe("slugify", () => {
    it("should convert normal text to slug", () => {
      expect(slugify("Hello World")).toBe("hello-world");
    });

    it("should handle special characters and punctuation", () => {
      expect(slugify("Hello! @World# $Test%")).toBe("hello-world-test");
    });

    it("should collapse multiple spaces and hyphens", () => {
      expect(slugify("this   is -- a  test")).toBe("this-is-a-test");
    });

    it("should trim trailing and leading spaces/hyphens", () => {
      expect(slugify("  -hello world-  ")).toBe("hello-world");
    });

    it("should handle empty strings", () => {
      expect(slugify("")).toBe("");
      expect(slugify("   ")).toBe("");
    });
  });

  describe("calculateProgress", () => {
    it("should return correct percentage", () => {
      expect(calculateProgress(5, 10)).toBe(50);
      expect(calculateProgress(1, 3)).toBe(33); // Rounds correctly
    });

    it("should return 0 when total is 0 to prevent division by zero", () => {
      expect(calculateProgress(5, 0)).toBe(0);
    });

    it("should handle 100% and over 100%", () => {
      expect(calculateProgress(10, 10)).toBe(100);
      expect(calculateProgress(15, 10)).toBe(150);
    });
  });

  describe("formatFileSize", () => {
    it("should format bytes", () => {
      expect(formatFileSize(500)).toBe("500 B");
    });

    it("should format kilobytes", () => {
      expect(formatFileSize(1024)).toBe("1.0 KB");
      expect(formatFileSize(1536)).toBe("1.5 KB");
    });

    it("should format megabytes", () => {
      expect(formatFileSize(1024 * 1024)).toBe("1.0 MB");
      expect(formatFileSize(1024 * 1024 * 2.5)).toBe("2.5 MB");
    });

    it("should format gigabytes", () => {
      expect(formatFileSize(1024 * 1024 * 1024)).toBe("1.0 GB");
    });

    it("should handle bigint input", () => {
      expect(formatFileSize(BigInt(1024))).toBe("1.0 KB");
    });

    it("should handle zero", () => {
      expect(formatFileSize(0)).toBe("0 B");
    });
  });

  describe("debounce", () => {
    it("should only call the function once after the delay", async () => {
      let callCount = 0;
      const fn = () => {
        callCount++;
      };

      const debouncedFn = debounce(fn, 50);

      debouncedFn();
      debouncedFn();
      debouncedFn();

      expect(callCount).toBe(0); // Not called immediately

      // Wait for delay
      await new Promise((resolve) => setTimeout(resolve, 60));

      expect(callCount).toBe(1); // Called exactly once
    });

    it("should preserve arguments", async () => {
      let result = 0;
      const fn = (a: number, b: number) => {
        result = a + b;
      };

      const debouncedFn = debounce(fn, 50);

      debouncedFn(1, 2);
      debouncedFn(3, 4); // This one should be executed

      await new Promise((resolve) => setTimeout(resolve, 60));

      expect(result).toBe(7);
    });
  });

  describe("TTLCache", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("should set and get a value", () => {
      const cache = new TTLCache<string>(10000);
      cache.set("key1", "value1");
      expect(cache.get("key1")).toBe("value1");
      cache.destroy();
    });

    it("should return undefined for non-existent keys", () => {
      const cache = new TTLCache<string>(10000);
      expect(cache.get("non-existent")).toBeUndefined();
      cache.destroy();
    });

    it("should return undefined for expired keys", () => {
      const cache = new TTLCache<string>(5000);
      cache.set("key1", "value1");

      vi.advanceTimersByTime(5001);

      expect(cache.get("key1")).toBeUndefined();
      cache.destroy();
    });

    it("should delete a key explicitly", () => {
      const cache = new TTLCache<string>(10000);
      cache.set("key1", "value1");

      cache.delete("key1");

      expect(cache.get("key1")).toBeUndefined();
      cache.destroy();
    });

    it("should clear all keys", () => {
      const cache = new TTLCache<string>(10000);
      cache.set("key1", "value1");
      cache.set("key2", "value2");

      cache.clear();

      expect(cache.get("key1")).toBeUndefined();
      expect(cache.get("key2")).toBeUndefined();
      cache.destroy();
    });

    it("should isolate multiple entries", () => {
      const cache = new TTLCache<string>(10000);
      cache.set("key1", "value1");
      cache.set("key2", "value2");

      expect(cache.get("key1")).toBe("value1");
      expect(cache.get("key2")).toBe("value2");
      cache.destroy();
    });

    it("should clean up expired entries periodically", () => {
      const cache = new TTLCache<string>(1000);
      cache.set("key1", "value1");

      // Cleanup interval is max(60000, ttlMs) = 60000
      vi.advanceTimersByTime(60001);

      expect(cache.get("key1")).toBeUndefined();
      cache.destroy();
    });
  });
});
