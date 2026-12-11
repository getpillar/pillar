import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { monitoringConfig, serverConfig } from "./env.js";

export type OTelSpanKind =
  | "INTERNAL"
  | "SERVER"
  | "CLIENT"
  | "PRODUCER"
  | "CONSUMER";

export interface TraceSpanContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  reqId?: string;
  sampled: boolean;
}

export interface TraceSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  reqId?: string;
  name: string;
  kind: OTelSpanKind;
  startTime: number;
  startHrTimeNs: bigint;
  endTime?: number;
  endHrTimeNs?: bigint;
  durationMs?: number;
  status: "OK" | "ERROR";
  sampled: boolean;
  attributes: Record<string, unknown>;
}

export interface ParsedTraceparent {
  traceId: string;
  parentSpanId: string;
  sampled: boolean;
}

export interface TraceOptions {
  name: string;
  kind?: OTelSpanKind;
  attributes?: Record<string, unknown>;
  parentSpanId?: string;
  traceId?: string;
  traceparent?: string;
  reqId?: string;
  serviceName?: string;
  onComplete?: (span: TraceSpan, error?: unknown) => void;
}

export interface OtlpExporterConfig {
  endpoint?: string;
  headers?: Record<string, string>;
  serviceName?: string;
  environment?: string;
  maxBatchSize?: number;
  maxQueueSize?: number;
  flushIntervalMs?: number;
  fetchImpl?: typeof fetch;
}

export const traceContext = new AsyncLocalStorage<TraceSpanContext>();

const ALL_ZERO_TRACE_ID = "00000000000000000000000000000000";
const ALL_ZERO_SPAN_ID = "0000000000000000";
const TRACE_ID_REGEX = /^[0-9a-f]{32}$/i;
const SPAN_ID_REGEX = /^[0-9a-f]{16}$/i;
const EPOCH_BASE_NS = BigInt(Date.now()) * 1_000_000n - process.hrtime.bigint();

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

export function parseTraceparent(
  traceparent?: string,
): ParsedTraceparent | null {
  if (!traceparent || typeof traceparent !== "string") {
    return null;
  }
  const parts = traceparent.trim().split("-");
  if (parts.length < 4 || parts[0] !== "00") {
    return null;
  }
  const traceId = parts[1]?.toLowerCase();
  const parentSpanId = parts[2]?.toLowerCase();
  const flags = parts[3];
  if (
    !traceId ||
    !TRACE_ID_REGEX.test(traceId) ||
    traceId === ALL_ZERO_TRACE_ID ||
    !parentSpanId ||
    !SPAN_ID_REGEX.test(parentSpanId) ||
    parentSpanId === ALL_ZERO_SPAN_ID ||
    !flags ||
    !/^[0-9a-f]{2}$/i.test(flags)
  ) {
    return null;
  }
  const sampled = (Number.parseInt(flags, 16) & 0x01) === 0x01;
  return { traceId, parentSpanId, sampled };
}

export function getActiveTraceContext(): TraceSpanContext | undefined {
  return traceContext.getStore();
}

export function runWithTraceContext<T>(ctx: TraceSpanContext, fn: () => T): T {
  return traceContext.run(ctx, fn);
}

/**
 * Extracts W3C `traceparent` and `x-request-id` from incoming HTTP headers.
 */
export function resolveTraceContextFromHeaders(
  headers: Record<string, string | string[] | undefined>,
  fallbackReqId?: string,
): {
  traceId: string;
  parentSpanId?: string;
  reqId?: string;
  sampled: boolean;
} {
  const rawTraceparent = Array.isArray(headers.traceparent)
    ? headers.traceparent[0]
    : headers.traceparent;
  const rawReqId = Array.isArray(headers["x-request-id"])
    ? headers["x-request-id"][0]
    : headers["x-request-id"];
  const parsed = parseTraceparent(rawTraceparent);
  const reqId =
    (typeof rawReqId === "string" && rawReqId.trim() !== ""
      ? rawReqId.trim()
      : undefined) ?? fallbackReqId;

  if (parsed) {
    return {
      traceId: parsed.traceId,
      parentSpanId: parsed.parentSpanId,
      reqId,
      sampled: parsed.sampled,
    };
  }

  return {
    traceId: generateTraceId(),
    reqId,
    sampled: shouldSampleTrace(),
  };
}

/**
 * Injects active W3C `traceparent` and `x-request-id` headers into outbound HTTP requests.
 */
export function injectTraceHeaders(
  baseHeaders: Record<string, string> = {},
): Record<string, string> {
  const active = traceContext.getStore();
  if (!active) {
    return { ...baseHeaders };
  }
  return {
    ...baseHeaders,
    traceparent: formatTraceparent(
      active.traceId,
      active.spanId,
      active.sampled,
    ),
    ...(active.reqId ? { "x-request-id": active.reqId } : {}),
  };
}

export interface BullmqTraceMetadata {
  traceparent?: string;
  reqId?: string;
}

/**
 * Injects active trace context into BullMQ job data under `_trace` without mutating caller objects.
 */
export function injectBullmqTraceMetadata<T extends Record<string, unknown>>(
  data: T,
): T & { _trace?: BullmqTraceMetadata } {
  const active = traceContext.getStore();
  if (!active) {
    return data;
  }
  return {
    ...data,
    _trace: {
      traceparent: formatTraceparent(
        active.traceId,
        active.spanId,
        active.sampled,
      ),
      ...(active.reqId ? { reqId: active.reqId } : {}),
    },
  };
}

/**
 * Extracts trace metadata embedded by `injectBullmqTraceMetadata` from a BullMQ job payload.
 */
export function extractBullmqTraceMetadata(
  data: unknown,
): BullmqTraceMetadata | undefined {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return undefined;
  }
  const traceField = (data as { _trace?: unknown })._trace;
  if (!traceField || typeof traceField !== "object") {
    return undefined;
  }
  const typed = traceField as { traceparent?: unknown; reqId?: unknown };
  const traceparent =
    typeof typed.traceparent === "string" ? typed.traceparent : undefined;
  const reqId = typeof typed.reqId === "string" ? typed.reqId : undefined;
  if (!traceparent && !reqId) {
    return undefined;
  }
  return { traceparent, reqId };
}

export function shouldSampleTrace(
  sampleRate = monitoringConfig.otelSampleRate,
): boolean {
  if (sampleRate >= 1) return true;
  if (sampleRate <= 0) return false;
  return Math.random() < sampleRate;
}

export function parseOtlpHeaders(raw?: string): Record<string, string> {
  if (!raw || raw.trim() === "") {
    return {};
  }
  const entries: Array<[string, string]> = [];
  for (const part of raw.split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key && value) {
      entries.push([key, value]);
    }
  }
  return Object.fromEntries(entries);
}

function toOtlpSpanKind(kind: OTelSpanKind): number {
  switch (kind) {
    case "INTERNAL":
      return 1;
    case "SERVER":
      return 2;
    case "CLIENT":
      return 3;
    case "PRODUCER":
      return 4;
    case "CONSUMER":
      return 5;
  }
}

function toOtlpAttributes(
  attrs: Record<string, unknown>,
): Array<{ key: string; value: Record<string, unknown> }> {
  const out: Array<{ key: string; value: Record<string, unknown> }> = [];
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined || val === null) continue;
    if (typeof val === "string") {
      out.push({ key, value: { stringValue: val } });
    } else if (typeof val === "boolean") {
      out.push({ key, value: { boolValue: val } });
    } else if (typeof val === "number" && Number.isFinite(val)) {
      if (Number.isInteger(val)) {
        out.push({ key, value: { intValue: String(val) } });
      } else {
        out.push({ key, value: { doubleValue: val } });
      }
    } else {
      out.push({ key, value: { stringValue: String(val) } });
    }
  }
  return out;
}

function toUnixNanoString(hrTimeNs: bigint): string {
  return (EPOCH_BASE_NS + hrTimeNs).toString();
}

export interface OtlpSpanPayload {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: Array<{ key: string; value: Record<string, unknown> }>;
  status: { code: number; message?: string };
}

/**
 * Lightweight, zero-dependency OpenTelemetry OTLP/HTTP JSON trace exporter.
 * Buffers completed spans in a bounded queue and ships batches asynchronously.
 */
export class OtlpTraceExporter {
  private endpoint?: string;
  private headers: Record<string, string>;
  private serviceName: string;
  private environment: string;
  private maxBatchSize: number;
  private maxQueueSize: number;
  private flushIntervalMs: number;
  private fetchImpl: typeof fetch;
  private queue: OtlpSpanPayload[] = [];
  private timer: NodeJS.Timeout | undefined;
  private inFlightFlush: Promise<void> | null = null;

  constructor(config: OtlpExporterConfig = {}) {
    this.endpoint = (config.endpoint ?? monitoringConfig.otlpEndpoint)?.replace(
      /\/+$/,
      "",
    );
    this.headers =
      config.headers ?? parseOtlpHeaders(monitoringConfig.otlpHeaders);
    this.serviceName =
      config.serviceName ?? monitoringConfig.otelServiceName ?? "pillar";
    this.environment = config.environment ?? serverConfig.nodeEnv;
    this.maxBatchSize = config.maxBatchSize ?? 64;
    this.maxQueueSize = config.maxQueueSize ?? 2048;
    this.flushIntervalMs = config.flushIntervalMs ?? 5000;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  configure(config: OtlpExporterConfig): void {
    if (config.endpoint !== undefined) {
      this.endpoint = config.endpoint.replace(/\/+$/, "") || undefined;
    }
    if (config.headers !== undefined) {
      this.headers = config.headers;
    }
    if (config.serviceName !== undefined) {
      this.serviceName = config.serviceName;
    }
    if (config.environment !== undefined) {
      this.environment = config.environment;
    }
    if (config.fetchImpl !== undefined) {
      this.fetchImpl = config.fetchImpl;
    }
  }

  isEnabled(): boolean {
    return Boolean(this.endpoint);
  }

  getPendingCount(): number {
    return this.queue.length;
  }

  recordSpan(span: TraceSpan, serviceNameOverride?: string): void {
    if (!this.endpoint || !span.sampled) {
      return;
    }

    const endHr = span.endHrTimeNs ?? process.hrtime.bigint();
    const attrs: Record<string, unknown> = {
      ...span.attributes,
      ...(span.reqId ? { "pillar.request_id": span.reqId } : {}),
    };
    if (serviceNameOverride) {
      attrs["service.name"] = serviceNameOverride;
    }

    const payload: OtlpSpanPayload = {
      traceId: span.traceId,
      spanId: span.spanId,
      ...(span.parentSpanId ? { parentSpanId: span.parentSpanId } : {}),
      name: span.name,
      kind: toOtlpSpanKind(span.kind),
      startTimeUnixNano: toUnixNanoString(span.startHrTimeNs),
      endTimeUnixNano: toUnixNanoString(endHr),
      attributes: toOtlpAttributes(attrs),
      status:
        span.status === "ERROR"
          ? {
              code: 2,
              message:
                typeof span.attributes.error === "string"
                  ? span.attributes.error
                  : "ERROR",
            }
          : { code: 1 },
    };

    if (this.queue.length >= this.maxQueueSize) {
      this.queue.shift();
    }
    this.queue.push(payload);

    if (this.queue.length >= this.maxBatchSize) {
      void this.flush();
    } else {
      this.ensureTimer();
    }
  }

  private ensureTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    this.timer.unref();
  }

  async flush(): Promise<void> {
    if (!this.endpoint || this.queue.length === 0) {
      return;
    }
    if (this.inFlightFlush) {
      await this.inFlightFlush;
      if (this.queue.length === 0) return;
    }

    const executeFlush = async () => {
      while (this.queue.length > 0 && this.endpoint) {
        const batch = this.queue.splice(0, this.maxBatchSize);
        const targetUrl = this.endpoint.endsWith("/v1/traces")
          ? this.endpoint
          : `${this.endpoint}/v1/traces`;

        const body = JSON.stringify({
          resourceSpans: [
            {
              resource: {
                attributes: toOtlpAttributes({
                  "service.name": this.serviceName,
                  "deployment.environment": this.environment,
                }),
              },
              scopeSpans: [
                {
                  scope: {
                    name: "@pillar/telemetry",
                    version: "1.0.0",
                  },
                  spans: batch,
                },
              ],
            },
          ],
        });

        try {
          await this.fetchImpl(targetUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...this.headers,
            },
            body,
            signal: AbortSignal.timeout(3000),
          });
        } catch {
          // Non-fatal: observability transport errors must never disrupt business traffic
          break;
        }
      }
    };

    this.inFlightFlush = executeFlush().finally(() => {
      this.inFlightFlush = null;
    });
    await this.inFlightFlush;
  }

  async shutdown(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    await this.flush();
  }
}

export const defaultOtlpExporter = new OtlpTraceExporter();

export function configureOtlpTracer(config: OtlpExporterConfig): void {
  defaultOtlpExporter.configure(config);
}

export async function flushOtlpTraces(): Promise<void> {
  await defaultOtlpExporter.flush();
}

export async function shutdownOtlpTracer(): Promise<void> {
  await defaultOtlpExporter.shutdown();
}

export function createTraceSpan(
  name: string,
  attributes: Record<string, unknown> = {},
  parentSpanId?: string,
  existingTraceId?: string,
  options?: {
    kind?: OTelSpanKind;
    reqId?: string;
    sampled?: boolean;
  },
): TraceSpan {
  const active = traceContext.getStore();
  const traceId = existingTraceId || active?.traceId || generateTraceId();
  const resolvedParent = parentSpanId ?? active?.spanId;
  const spanId = generateSpanId();

  return {
    traceId,
    spanId,
    parentSpanId: resolvedParent,
    reqId: options?.reqId ?? active?.reqId,
    name,
    kind: options?.kind ?? "INTERNAL",
    startTime: Date.now(),
    startHrTimeNs: process.hrtime.bigint(),
    status: "OK",
    sampled: options?.sampled ?? active?.sampled ?? shouldSampleTrace(),
    attributes: { ...attributes },
  };
}

/**
 * Executes an async operation within an active W3C trace span (`traceContext`)
 * and ships completed spans to the configured OTLP/HTTP collector.
 */
export async function traceAsync<T>(
  options: TraceOptions | string,
  fn: (span: TraceSpan) => Promise<T>,
): Promise<T> {
  const opts: TraceOptions =
    typeof options === "string" ? { name: options } : options;
  const active = traceContext.getStore();
  const parsedHeader = parseTraceparent(opts.traceparent);

  const traceId =
    opts.traceId ||
    parsedHeader?.traceId ||
    active?.traceId ||
    generateTraceId();
  const parentSpanId =
    opts.parentSpanId || parsedHeader?.parentSpanId || active?.spanId;
  const sampled =
    parsedHeader?.sampled ?? active?.sampled ?? shouldSampleTrace();
  const reqId = opts.reqId ?? active?.reqId;

  const span = createTraceSpan(
    opts.name,
    opts.attributes || {},
    parentSpanId,
    traceId,
    {
      kind: opts.kind ?? "INTERNAL",
      reqId,
      sampled,
    },
  );

  return traceContext.run(
    {
      traceId: span.traceId,
      spanId: span.spanId,
      parentSpanId: span.parentSpanId,
      reqId: span.reqId,
      sampled: span.sampled,
    },
    async () => {
      try {
        const result = await fn(span);
        span.endTime = Date.now();
        span.endHrTimeNs = process.hrtime.bigint();
        span.durationMs = span.endTime - span.startTime;
        span.status = "OK";
        defaultOtlpExporter.recordSpan(span, opts.serviceName);
        opts.onComplete?.(span);
        return result;
      } catch (err: unknown) {
        span.endTime = Date.now();
        span.endHrTimeNs = process.hrtime.bigint();
        span.durationMs = span.endTime - span.startTime;
        span.status = "ERROR";
        const errorMsg = err instanceof Error ? err.message : String(err);
        span.attributes.error = errorMsg;
        defaultOtlpExporter.recordSpan(span, opts.serviceName);
        opts.onComplete?.(span, err);
        throw err;
      }
    },
  );
}
