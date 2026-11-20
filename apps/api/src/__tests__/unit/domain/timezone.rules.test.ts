import { describe, it, expect } from "vitest";
import {
  isValidIanaTimezone,
  resolveProjectTimezone,
  getProjectDateBoundary,
  getProjectDateRange,
  getProjectToday,
} from "@/modules/labor/domain/timezone.rules.js";

describe("Labor Domain: Timezone Rules (REL-02)", () => {
  describe("isValidIanaTimezone", () => {
    it("returns true for valid IANA timezones", () => {
      expect(isValidIanaTimezone("America/Los_Angeles")).toBe(true);
      expect(isValidIanaTimezone("America/New_York")).toBe(true);
      expect(isValidIanaTimezone("America/Chicago")).toBe(true);
      expect(isValidIanaTimezone("UTC")).toBe(true);
      expect(isValidIanaTimezone("Europe/London")).toBe(true);
      expect(isValidIanaTimezone("Asia/Tokyo")).toBe(true);
    });

    it("returns false for invalid timezones and non-string inputs", () => {
      expect(isValidIanaTimezone("")).toBe(false);
      expect(isValidIanaTimezone("Invalid/Timezone")).toBe(false);
      expect(isValidIanaTimezone("NotAReal/Timezone")).toBe(false);
      expect(isValidIanaTimezone(null as unknown as string)).toBe(false);
      expect(isValidIanaTimezone(undefined as unknown as string)).toBe(false);
    });
  });

  describe("resolveProjectTimezone", () => {
    it("uses project.timezone when it is a valid IANA timezone", () => {
      expect(
        resolveProjectTimezone({
          timezone: "America/Chicago",
          state: "CA",
        }),
      ).toBe("America/Chicago");

      expect(
        resolveProjectTimezone({
          timezone: "America/New_York",
        }),
      ).toBe("America/New_York");
    });

    it("falls back to US state abbreviation when timezone is missing or invalid", () => {
      expect(
        resolveProjectTimezone({
          timezone: null,
          state: "CA",
        }),
      ).toBe("America/Los_Angeles");

      expect(
        resolveProjectTimezone({
          timezone: "Invalid/TZ",
          state: "tx",
        }),
      ).toBe("America/Chicago");

      expect(
        resolveProjectTimezone({
          state: "NY",
        }),
      ).toBe("America/New_York");

      expect(
        resolveProjectTimezone({
          state: "CO",
        }),
      ).toBe("America/Denver");
    });

    it("falls back to US state full name when timezone is missing or invalid", () => {
      expect(
        resolveProjectTimezone({
          state: "California",
        }),
      ).toBe("America/Los_Angeles");

      expect(
        resolveProjectTimezone({
          state: "New York",
        }),
      ).toBe("America/New_York");

      expect(
        resolveProjectTimezone({
          state: "washington",
        }),
      ).toBe("America/Los_Angeles");
    });

    it("defaults to UTC when timezone and state are missing or unrecognized", () => {
      expect(resolveProjectTimezone()).toBe("UTC");
      expect(resolveProjectTimezone({})).toBe("UTC");
      expect(resolveProjectTimezone({ state: "UnknownState" })).toBe("UTC");
      expect(resolveProjectTimezone({ timezone: "Invalid" })).toBe("UTC");
    });
  });

  describe("getProjectDateBoundary (Server-Timezone Shift Prevention)", () => {
    it("correctly attributes California evening shift (02:00 UTC next day) to the current local day", () => {
      // Worker clocks in at 6:00 PM PST on Nov 20, 2026.
      // In UTC, this is 2:00 AM on Nov 21, 2026.
      const eveningShiftUtc = new Date("2026-11-21T02:00:00.000Z");

      // In America/Los_Angeles, the local date must be Nov 20, 2026.
      const boundaryPst = getProjectDateBoundary(
        eveningShiftUtc,
        "America/Los_Angeles",
      );
      expect(boundaryPst.toISOString()).toBe("2026-11-20T00:00:00.000Z");

      // On a pure UTC server without timezone logic, it would have been Nov 21.
      const boundaryUtc = getProjectDateBoundary(eveningShiftUtc, "UTC");
      expect(boundaryUtc.toISOString()).toBe("2026-11-21T00:00:00.000Z");
    });

    it("correctly attributes East Coast evening shift (01:00 UTC next day) to current local day", () => {
      // 8:00 PM EST on Dec 15, 2026 is 01:00 UTC Dec 16, 2026.
      const eveningShiftUtc = new Date("2026-12-16T01:00:00.000Z");
      const boundaryEst = getProjectDateBoundary(
        eveningShiftUtc,
        "America/New_York",
      );
      expect(boundaryEst.toISOString()).toBe("2026-12-15T00:00:00.000Z");
    });

    it("correctly attributes early morning Tokyo shift (23:00 UTC prev day) to current local day", () => {
      // 8:00 AM JST on May 10, 2026 is 23:00 UTC May 9, 2026.
      const morningShiftUtc = new Date("2026-05-09T23:00:00.000Z");
      const boundaryJst = getProjectDateBoundary(morningShiftUtc, "Asia/Tokyo");
      expect(boundaryJst.toISOString()).toBe("2026-05-10T00:00:00.000Z");
    });

    it("falls back to UTC date when timezone is invalid", () => {
      const date = new Date("2026-07-04T15:30:00.000Z");
      const boundary = getProjectDateBoundary(date, "Invalid/Timezone");
      expect(boundary.toISOString()).toBe("2026-07-04T00:00:00.000Z");
    });
  });

  describe("getProjectToday and getProjectDateRange", () => {
    it("returns a Date at midnight UTC", () => {
      const today = getProjectToday("America/Chicago");
      expect(today.getUTCHours()).toBe(0);
      expect(today.getUTCMinutes()).toBe(0);
      expect(today.getUTCSeconds()).toBe(0);
      expect(today.getUTCMilliseconds()).toBe(0);
    });

    it("calculates exact date range spanning N days back in project timezone", () => {
      const refDate = new Date("2026-11-21T02:00:00.000Z"); // Nov 20 in LA
      const { start, end } = getProjectDateRange(
        7,
        "America/Los_Angeles",
        refDate,
      );

      expect(end.toISOString()).toBe("2026-11-20T00:00:00.000Z");
      expect(start.toISOString()).toBe("2026-11-13T00:00:00.000Z");
      const diffDays =
        (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
      expect(diffDays).toBe(7);
    });
  });
});
