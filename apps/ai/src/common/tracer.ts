import { randomBytes } from "node:crypto";
import { logger } from "./logger.js";

export interface TraceSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTime: number;
  endTime?: number;
  durationMs?: number;
  status: "OK" | "ERROR";
  attributes: Record<string, unknown>;
}

export function generateTraceId(): string {
  return randomBytes(16).toString("hex");
}

export function generateSpanId(): string {
  return randomBytes(8).toString("hex");
}

export function formatTraceparent(
  traceId: string,
  spanId: string,
  sampled = true,
): string {
  const flags = sampled ? "01" : "00";
  return `00-${traceId}-${spanId}-${flags}`;
}

export function parseTraceparent(traceparent?: string): {
  traceId: string;
  parentSpanId?: string;
} | null {
  if (!traceparent || typeof traceparent !== "string") {
    return null;
  }
  const parts = traceparent.split("-");
  if (parts.length < 4 || parts[0] !== "00") {
    return null;
  }
  const traceId = parts[1];
  const parentSpanId = parts[2];
  if (
    !traceId ||
    traceId.length !== 32 ||
    !parentSpanId ||
    parentSpanId.length !== 16
  ) {
    return null;
  }
  return { traceId, parentSpanId };
}

export function createTraceSpan(
  name: string,
  attributes: Record<string, unknown> = {},
  parentSpanId?: string,
  existingTraceId?: string,
): TraceSpan {
  const traceId = existingTraceId || generateTraceId();
  const spanId = generateSpanId();

  return {
    traceId,
    spanId,
    parentSpanId,
    name,
    startTime: Date.now(),
    status: "OK",
    attributes: { ...attributes },
  };
}

export interface TraceOptions {
  name: string;
  attributes?: Record<string, unknown>;
  parentSpanId?: string;
  traceId?: string;
  traceparent?: string;
}

/**
 * Wraps an asynchronous operation in an OpenTelemetry-compliant trace span.
 */
export async function traceAsync<T>(
  options: TraceOptions | string,
  fn: (span: TraceSpan) => Promise<T>,
): Promise<T> {
  const opts: TraceOptions =
    typeof options === "string" ? { name: options } : options;
  const parsedHeader = parseTraceparent(opts.traceparent);

  const traceId = opts.traceId || parsedHeader?.traceId || generateTraceId();
  const parentSpanId = opts.parentSpanId || parsedHeader?.parentSpanId;

  const span = createTraceSpan(
    opts.name,
    opts.attributes || {},
    parentSpanId,
    traceId,
  );

  try {
    const result = await fn(span);
    span.endTime = Date.now();
    span.durationMs = span.endTime - span.startTime;
    span.status = "OK";

    logger.info(
      {
        telemetry: {
          traceId: span.traceId,
          spanId: span.spanId,
          parentSpanId: span.parentSpanId || null,
          name: span.name,
          durationMs: span.durationMs,
          status: span.status,
          attributes: span.attributes,
        },
      },
      `[OTel Trace] ${span.name} completed in ${span.durationMs}ms`,
    );

    return result;
  } catch (err: unknown) {
    span.endTime = Date.now();
    span.durationMs = span.endTime - span.startTime;
    span.status = "ERROR";
    const errorMsg = err instanceof Error ? err.message : String(err);
    span.attributes.error = errorMsg;

    logger.error(
      {
        telemetry: {
          traceId: span.traceId,
          spanId: span.spanId,
          parentSpanId: span.parentSpanId || null,
          name: span.name,
          durationMs: span.durationMs,
          status: span.status,
          error: errorMsg,
          attributes: span.attributes,
        },
      },
      `[OTel Trace Error] ${span.name} failed after ${span.durationMs}ms: ${errorMsg}`,
    );

    throw err;
  }
}
