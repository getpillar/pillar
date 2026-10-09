/**
 * Utilities for secure CSV generation and Formula Injection (CWE-1236) prevention.
 */

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Sanitizes a single cell value to prevent CSV Formula Injection.
 * Prepends a single quote if the value starts with dangerous formula characters (=, +, -, @, \t, \r).
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  let str: string;
  if (value instanceof Date) {
    str = value.toISOString();
  } else {
    str = String(value);
  }

  // If the cell begins with formula trigger characters, neutralize it with a leading single quote
  if (FORMULA_TRIGGER_REGEX.test(str)) {
    str = `'${str}`;
  }

  // Escape double quotes per RFC 4180
  return str.replace(/"/g, '""');
}

/**
 * Formats an array of field values into an RFC 4180 compliant, injection-safe CSV row.
 */
export function formatCsvRow(fields: unknown[]): string {
  return fields.map((field) => `"${sanitizeCsvCell(field)}"`).join(",");
}

/**
 * Sanitizes all string values within an object record before passing to structured CSV stringifiers.
 */
export function sanitizeRecordForCsv(
  record: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const sanitized: Record<string, string | number | boolean> = {};

  for (const [key, val] of Object.entries(record)) {
    if (val === null || val === undefined) {
      sanitized[key] = "";
    } else if (typeof val === "number" || typeof val === "boolean") {
      sanitized[key] = val;
    } else {
      const strVal = String(val);
      if (FORMULA_TRIGGER_REGEX.test(strVal)) {
        sanitized[key] = `'${strVal}`;
      } else {
        sanitized[key] = strVal;
      }
    }
  }

  return sanitized;
}
