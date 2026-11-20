/**
 * Domain rules and utilities for project timezone resolution and date boundary derivation.
 * Resolves the server-timezone discrepancy where evening workers' shifts are erroneously
 * recorded under the next UTC day.
 */

const US_STATE_TIMEZONES = new Map<string, string>([
  ["AL", "America/Chicago"],
  ["AK", "America/Anchorage"],
  ["AZ", "America/Phoenix"],
  ["AR", "America/Chicago"],
  ["CA", "America/Los_Angeles"],
  ["CO", "America/Denver"],
  ["CT", "America/New_York"],
  ["DE", "America/New_York"],
  ["FL", "America/New_York"],
  ["GA", "America/New_York"],
  ["HI", "Pacific/Honolulu"],
  ["ID", "America/Boise"],
  ["IL", "America/Chicago"],
  ["IN", "America/Indiana/Indianapolis"],
  ["IA", "America/Chicago"],
  ["KS", "America/Chicago"],
  ["KY", "America/New_York"],
  ["LA", "America/Chicago"],
  ["ME", "America/New_York"],
  ["MD", "America/New_York"],
  ["MA", "America/New_York"],
  ["MI", "America/Detroit"],
  ["MN", "America/Chicago"],
  ["MS", "America/Chicago"],
  ["MO", "America/Chicago"],
  ["MT", "America/Denver"],
  ["NE", "America/Chicago"],
  ["NV", "America/Los_Angeles"],
  ["NH", "America/New_York"],
  ["NJ", "America/New_York"],
  ["NM", "America/Denver"],
  ["NY", "America/New_York"],
  ["NC", "America/New_York"],
  ["ND", "America/Chicago"],
  ["OH", "America/New_York"],
  ["OK", "America/Chicago"],
  ["OR", "America/Los_Angeles"],
  ["PA", "America/New_York"],
  ["RI", "America/New_York"],
  ["SC", "America/New_York"],
  ["SD", "America/Chicago"],
  ["TN", "America/Chicago"],
  ["TX", "America/Chicago"],
  ["UT", "America/Denver"],
  ["VT", "America/New_York"],
  ["VA", "America/New_York"],
  ["WA", "America/Los_Angeles"],
  ["WV", "America/New_York"],
  ["WI", "America/Chicago"],
  ["WY", "America/Denver"],
  ["DC", "America/New_York"],
]);

const US_STATE_NAME_TO_CODE = new Map<string, string>([
  ["alabama", "AL"],
  ["alaska", "AK"],
  ["arizona", "AZ"],
  ["arkansas", "AR"],
  ["california", "CA"],
  ["colorado", "CO"],
  ["connecticut", "CT"],
  ["delaware", "DE"],
  ["florida", "FL"],
  ["georgia", "GA"],
  ["hawaii", "HI"],
  ["idaho", "ID"],
  ["illinois", "IL"],
  ["indiana", "IN"],
  ["iowa", "IA"],
  ["kansas", "KS"],
  ["kentucky", "KY"],
  ["louisiana", "LA"],
  ["maine", "ME"],
  ["maryland", "MD"],
  ["massachusetts", "MA"],
  ["michigan", "MI"],
  ["minnesota", "MN"],
  ["mississippi", "MS"],
  ["missouri", "MO"],
  ["montana", "MT"],
  ["nebraska", "NE"],
  ["nevada", "NV"],
  ["new hampshire", "NH"],
  ["new jersey", "NJ"],
  ["new mexico", "NM"],
  ["new york", "NY"],
  ["north carolina", "NC"],
  ["north dakota", "ND"],
  ["ohio", "OH"],
  ["oklahoma", "OK"],
  ["oregon", "OR"],
  ["pennsylvania", "PA"],
  ["rhode island", "RI"],
  ["south carolina", "SC"],
  ["south dakota", "SD"],
  ["tennessee", "TN"],
  ["texas", "TX"],
  ["utah", "UT"],
  ["vermont", "VT"],
  ["virginia", "VA"],
  ["washington", "WA"],
  ["west virginia", "WV"],
  ["wisconsin", "WI"],
  ["wyoming", "WY"],
  ["district of columbia", "DC"],
]);

/**
 * Validates whether a given string is a recognized IANA timezone identifier.
 */
export function isValidIanaTimezone(timezone: string): boolean {
  if (!timezone || typeof timezone !== "string") return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the effective IANA timezone for a project:
 * 1. Explicit project.timezone if valid
 * 2. Inferred from project.state (code or full name)
 * 3. Default fallback to "UTC"
 */
export function resolveProjectTimezone(project?: {
  timezone?: string | null;
  state?: string | null;
}): string {
  if (project?.timezone && isValidIanaTimezone(project.timezone)) {
    return project.timezone;
  }

  if (project?.state) {
    const rawState = project.state.trim();
    const upperState = rawState.toUpperCase();
    const tzByCode = US_STATE_TIMEZONES.get(upperState);
    if (tzByCode) {
      return tzByCode;
    }

    const lowerState = rawState.toLowerCase();
    const mappedCode = US_STATE_NAME_TO_CODE.get(lowerState);
    if (mappedCode) {
      const tzByName = US_STATE_TIMEZONES.get(mappedCode);
      if (tzByName) {
        return tzByName;
      }
    }
  }

  return "UTC";
}

/**
 * Given a timestamp and an IANA timezone, returns a UTC Date normalized to
 * midnight UTC representing that exact calendar date in the specified timezone.
 *
 * Example:
 *   date = 2026-11-21T02:00:00.000Z (which is 2026-11-20 18:00:00 in America/Los_Angeles)
 *   timezone = "America/Los_Angeles"
 *   returns Date representing 2026-11-20T00:00:00.000Z
 */
export function getProjectDateBoundary(
  date: Date = new Date(),
  timezone: string = "UTC",
): Date {
  const effectiveTz = isValidIanaTimezone(timezone) ? timezone : "UTC";

  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: effectiveTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const parts = formatter.formatToParts(date);
    const yearStr = parts.find((p) => p.type === "year")?.value;
    const monthStr = parts.find((p) => p.type === "month")?.value;
    const dayStr = parts.find((p) => p.type === "day")?.value;

    if (yearStr && monthStr && dayStr) {
      const year = Number(yearStr);
      const month = Number(monthStr);
      const day = Number(dayStr);
      return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    }
  } catch {
    // Fallback on formatting error
  }

  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      0,
      0,
      0,
      0,
    ),
  );
}

/**
 * Returns midnight UTC representing "today" in the project's local timezone.
 */
export function getProjectToday(timezone: string = "UTC"): Date {
  return getProjectDateBoundary(new Date(), timezone);
}

/**
 * Calculates a range [start, end] in UTC calendar dates covering `daysBack` days
 * relative to a reference date in the specified project timezone.
 */
export function getProjectDateRange(
  daysBack: number,
  timezone: string = "UTC",
  referenceDate: Date = new Date(),
): { start: Date; end: Date } {
  const end = getProjectDateBoundary(referenceDate, timezone);
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - daysBack);
  return { start, end };
}
