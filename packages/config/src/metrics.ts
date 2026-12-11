import crypto from "node:crypto";

export type MetricLabels = Record<
  string,
  string | number | boolean | undefined
>;

const DEFAULT_HTTP_BUCKETS = [
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
];

function escapeLabelValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/"/g, '\\"');
}

function serializeLabels(labels?: MetricLabels): string {
  if (!labels) return "";
  const entries = Object.entries(labels)
    .filter(([, val]) => val !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return "";
  return `{${entries
    .map(([k, v]) => `${k}="${escapeLabelValue(String(v))}"`)
    .join(",")}}`;
}

function serializeLabelsWithLe(
  labels: MetricLabels | undefined,
  le: string,
): string {
  return serializeLabels({ ...(labels ?? {}), le });
}

export class PrometheusCounter {
  readonly name: string;
  readonly help: string;
  private readonly values = new Map<
    string,
    { labels?: MetricLabels; value: number }
  >();

  constructor(name: string, help: string) {
    this.name = name;
    this.help = help;
  }

  inc(labels?: MetricLabels, delta = 1): void {
    if (!Number.isFinite(delta) || delta < 0) return;
    const key = serializeLabels(labels);
    const existing = this.values.get(key);
    if (existing) {
      existing.value += delta;
    } else {
      this.values.set(key, { labels, value: delta });
    }
  }

  get(labels?: MetricLabels): number {
    return this.values.get(serializeLabels(labels))?.value ?? 0;
  }

  render(): string {
    const lines = [
      `# HELP ${this.name} ${this.help}`,
      `# TYPE ${this.name} counter`,
    ];
    for (const [labelStr, entry] of this.values.entries()) {
      lines.push(`${this.name}${labelStr} ${entry.value}`);
    }
    return lines.join("\n");
  }
}

export class PrometheusGauge {
  readonly name: string;
  readonly help: string;
  private readonly values = new Map<
    string,
    { labels?: MetricLabels; value: number }
  >();

  constructor(name: string, help: string) {
    this.name = name;
    this.help = help;
  }

  set(value: number, labels?: MetricLabels): void {
    if (!Number.isFinite(value)) return;
    const key = serializeLabels(labels);
    this.values.set(key, { labels, value });
  }

  inc(labels?: MetricLabels, delta = 1): void {
    if (!Number.isFinite(delta)) return;
    const key = serializeLabels(labels);
    const current = this.values.get(key)?.value ?? 0;
    this.values.set(key, { labels, value: current + delta });
  }

  get(labels?: MetricLabels): number {
    return this.values.get(serializeLabels(labels))?.value ?? 0;
  }

  render(): string {
    const lines = [
      `# HELP ${this.name} ${this.help}`,
      `# TYPE ${this.name} gauge`,
    ];
    for (const [labelStr, entry] of this.values.entries()) {
      lines.push(`${this.name}${labelStr} ${entry.value}`);
    }
    return lines.join("\n");
  }
}

interface HistogramSeries {
  labels?: MetricLabels;
  bucketCounts: number[];
  count: number;
  sum: number;
}

export class PrometheusHistogram {
  readonly name: string;
  readonly help: string;
  readonly buckets: number[];
  private readonly series = new Map<string, HistogramSeries>();

  constructor(
    name: string,
    help: string,
    buckets: number[] = DEFAULT_HTTP_BUCKETS,
  ) {
    this.name = name;
    this.help = help;
    this.buckets = [...buckets].sort((a, b) => a - b);
  }

  observe(value: number, labels?: MetricLabels): void {
    if (!Number.isFinite(value) || value < 0) return;
    const key = serializeLabels(labels);
    let entry = this.series.get(key);
    if (!entry) {
      entry = {
        labels,
        bucketCounts: this.buckets.map(() => 0),
        count: 0,
        sum: 0,
      };
      this.series.set(key, entry);
    }
    entry.count += 1;
    entry.sum += value;
    for (let i = 0; i < this.buckets.length; i += 1) {
      const bound = this.buckets.at(i);
      if (bound !== undefined && value <= bound) {
        const prev = entry.bucketCounts.at(i) ?? 0;
        entry.bucketCounts.splice(i, 1, prev + 1);
      }
    }
  }

  render(): string {
    const lines = [
      `# HELP ${this.name} ${this.help}`,
      `# TYPE ${this.name} histogram`,
    ];
    for (const [labelStr, entry] of this.series.entries()) {
      for (let i = 0; i < this.buckets.length; i += 1) {
        const bound = this.buckets.at(i);
        const count = entry.bucketCounts.at(i) ?? 0;
        if (bound !== undefined) {
          lines.push(
            `${this.name}_bucket${serializeLabelsWithLe(entry.labels, String(bound))} ${count}`,
          );
        }
      }
      lines.push(
        `${this.name}_bucket${serializeLabelsWithLe(entry.labels, "+Inf")} ${entry.count}`,
      );
      lines.push(`${this.name}_sum${labelStr} ${entry.sum}`);
      lines.push(`${this.name}_count${labelStr} ${entry.count}`);
    }
    return lines.join("\n");
  }
}

export class MetricsRegistry {
  private readonly metrics: Array<
    PrometheusCounter | PrometheusGauge | PrometheusHistogram
  > = [];
  private readonly hooks: Array<() => void | Promise<void>> = [];

  registerCounter(name: string, help: string): PrometheusCounter {
    const counter = new PrometheusCounter(name, help);
    this.metrics.push(counter);
    return counter;
  }

  registerGauge(name: string, help: string): PrometheusGauge {
    const gauge = new PrometheusGauge(name, help);
    this.metrics.push(gauge);
    return gauge;
  }

  registerHistogram(
    name: string,
    help: string,
    buckets?: number[],
  ): PrometheusHistogram {
    const histogram = new PrometheusHistogram(name, help, buckets);
    this.metrics.push(histogram);
    return histogram;
  }

  addScrapeHook(hook: () => void | Promise<void>): void {
    this.hooks.push(hook);
  }

  async renderPrometheus(): Promise<string> {
    for (const hook of this.hooks) {
      try {
        await hook();
      } catch {
        // Non-fatal: partial metrics still render if an optional collector fails
      }
    }
    return `${this.metrics.map((m) => m.render()).join("\n\n")}\n`;
  }
}

export interface ServiceMetrics {
  registry: MetricsRegistry;
  httpRequestsTotal: PrometheusCounter;
  httpErrors5xxTotal: PrometheusCounter;
  httpRequestDurationSeconds: PrometheusHistogram;
  dbQueriesTotal: PrometheusCounter;
  dbSlowQueriesTotal: PrometheusCounter;
  dbPoolConfiguredLimit: PrometheusGauge;
  bullmqQueueJobs: PrometheusGauge;
  bullmqJobsProcessedTotal: PrometheusCounter;
  bullmqJobDurationSeconds: PrometheusHistogram;
  aiLlmRequestsTotal: PrometheusCounter;
  aiLlmDurationSeconds: PrometheusHistogram;
  aiLlmTokensTotal: PrometheusCounter;
  aiLlmCostUsdTotal: PrometheusCounter;
  aiCircuitBreakerState: PrometheusGauge;
  processUptimeSeconds: PrometheusGauge;
  nodejsHeapUsedBytes: PrometheusGauge;
  nodejsHeapTotalBytes: PrometheusGauge;
  processResidentMemoryBytes: PrometheusGauge;
  render: () => Promise<string>;
}

/**
 * Creates a standard Prometheus metrics registry pre-wired with HTTP, DB, BullMQ,
 * PillarAI/LLM, and Node.js runtime metrics for a Pillar microservice.
 */
export function createServiceMetrics(serviceName: string): ServiceMetrics {
  const registry = new MetricsRegistry();

  const httpRequestsTotal = registry.registerCounter(
    "pillar_http_requests_total",
    "Total HTTP requests served",
  );
  const httpErrors5xxTotal = registry.registerCounter(
    "pillar_http_errors_5xx_total",
    "Total HTTP 5xx error responses",
  );
  const httpRequestDurationSeconds = registry.registerHistogram(
    "pillar_http_request_duration_seconds",
    "HTTP request duration in seconds",
  );

  const dbQueriesTotal = registry.registerCounter(
    "pillar_db_queries_total",
    "Total Prisma database queries observed in request/worker telemetry",
  );
  const dbSlowQueriesTotal = registry.registerCounter(
    "pillar_db_slow_queries_total",
    "Total Prisma slow database queries (>200ms)",
  );
  const dbPoolConfiguredLimit = registry.registerGauge(
    "pillar_db_pool_configured_limit",
    "Configured Prisma database connection_limit per process",
  );

  const bullmqQueueJobs = registry.registerGauge(
    "pillar_bullmq_queue_jobs",
    "Current BullMQ jobs per queue and state (waiting, active, failed, delayed)",
  );
  const bullmqJobsProcessedTotal = registry.registerCounter(
    "pillar_bullmq_jobs_processed_total",
    "Total BullMQ jobs processed by outcome",
  );
  const bullmqJobDurationSeconds = registry.registerHistogram(
    "pillar_bullmq_job_duration_seconds",
    "BullMQ job processing duration in seconds",
    [0.01, 0.05, 0.1, 0.5, 1, 2.5, 5, 15, 30, 60],
  );

  const aiLlmRequestsTotal = registry.registerCounter(
    "pillar_ai_llm_requests_total",
    "Total PillarAI LLM calls by model, status, and cache hit",
  );
  const aiLlmDurationSeconds = registry.registerHistogram(
    "pillar_ai_llm_duration_seconds",
    "PillarAI LLM request latency in seconds",
    [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 20, 30],
  );
  const aiLlmTokensTotal = registry.registerCounter(
    "pillar_ai_llm_tokens_total",
    "Total PillarAI LLM tokens consumed (input/output)",
  );
  const aiLlmCostUsdTotal = registry.registerCounter(
    "pillar_ai_llm_cost_usd_total",
    "Estimated PillarAI LLM spend in USD",
  );
  const aiCircuitBreakerState = registry.registerGauge(
    "pillar_ai_circuit_breaker_state",
    "PillarAI LLM circuit breaker state (0=CLOSED, 1=HALF_OPEN, 2=OPEN)",
  );

  const processUptimeSeconds = registry.registerGauge(
    "process_uptime_seconds",
    "Process uptime in seconds",
  );
  const nodejsHeapUsedBytes = registry.registerGauge(
    "nodejs_heap_used_bytes",
    "Node.js V8 heap used in bytes",
  );
  const nodejsHeapTotalBytes = registry.registerGauge(
    "nodejs_heap_total_bytes",
    "Node.js V8 heap total in bytes",
  );
  const processResidentMemoryBytes = registry.registerGauge(
    "process_resident_memory_bytes",
    "Resident set size (RSS) in bytes",
  );

  registry.addScrapeHook(() => {
    const mem = process.memoryUsage();
    processUptimeSeconds.set(process.uptime(), { service: serviceName });
    nodejsHeapUsedBytes.set(mem.heapUsed, { service: serviceName });
    nodejsHeapTotalBytes.set(mem.heapTotal, { service: serviceName });
    processResidentMemoryBytes.set(mem.rss, { service: serviceName });
  });

  return {
    registry,
    httpRequestsTotal,
    httpErrors5xxTotal,
    httpRequestDurationSeconds,
    dbQueriesTotal,
    dbSlowQueriesTotal,
    dbPoolConfiguredLimit,
    bullmqQueueJobs,
    bullmqJobsProcessedTotal,
    bullmqJobDurationSeconds,
    aiLlmRequestsTotal,
    aiLlmDurationSeconds,
    aiLlmTokensTotal,
    aiLlmCostUsdTotal,
    aiCircuitBreakerState,
    processUptimeSeconds,
    nodejsHeapUsedBytes,
    nodejsHeapTotalBytes,
    processResidentMemoryBytes,
    render: () => registry.renderPrometheus(),
  };
}

export const PROMETHEUS_CONTENT_TYPE =
  "text/plain; version=0.0.4; charset=utf-8";

/**
 * Authorizes an incoming `/metrics` scrape request when `METRICS_AUTH_TOKEN` is configured.
 * If no token is configured, scraping is allowed (expected behind VPC/internal network isolation).
 */
export function authorizeMetricsRequest(
  authorizationHeader?: string | string[],
  expectedToken?: string,
): boolean {
  if (!expectedToken) {
    return true;
  }
  const raw = Array.isArray(authorizationHeader)
    ? authorizationHeader[0]
    : authorizationHeader;
  if (!raw || !raw.startsWith("Bearer ")) {
    return false;
  }
  const provided = raw.slice(7).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedToken, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
