import {
  generateTraceId,
  generateSpanId,
  formatTraceparent,
  parseTraceparent,
  createTraceSpan as createBaseTraceSpan,
  traceAsync as traceBaseAsync,
  configureOtlpTracer,
  flushOtlpTraces,
  shutdownOtlpTracer,
  traceContext,
  type TraceSpan,
  type TraceOptions,
  type OTelSpanKind,
} from "@pillar/config";
import { logger } from "./logger.js";

export type { TraceSpan, TraceOptions, OTelSpanKind };
export {
  generateTraceId,
  generateSpanId,
  formatTraceparent,
  parseTraceparent,
  configureOtlpTracer,
  flushOtlpTraces,
  shutdownOtlpTracer,
  traceContext,
};

export function createTraceSpan(
  name: string,
  attributes: Record<string, unknown> = {},
  parentSpanId?: string,
  existingTraceId?: string,
): TraceSpan {
  return createBaseTraceSpan(name, attributes, parentSpanId, existingTraceId);
}

/**
 * Wraps an asynchronous operation in an OpenTelemetry-compliant trace span,
 * propagating W3C `traceparent` via AsyncLocalStorage, emitting structured Pino telemetry logs,
 * and exporting spans to the configured OTLP/HTTP endpoint.
 */
export async function traceAsync<T>(
  options: TraceOptions | string,
  fn: (span: TraceSpan) => Promise<T>,
): Promise<T> {
  const opts: TraceOptions =
    typeof options === "string" ? { name: options } : options;

  return traceBaseAsync(
    {
      ...opts,
      serviceName: opts.serviceName ?? "pillar-ai",
      onComplete: (span, err) => {
        if (err !== undefined) {
          const errorMsg = err instanceof Error ? err.message : String(err);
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
        } else {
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
        }
        opts.onComplete?.(span, err);
      },
    },
    fn,
  );
}
