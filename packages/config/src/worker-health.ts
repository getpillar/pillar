import http from "node:http";
import { authorizeMetricsRequest, PROMETHEUS_CONTENT_TYPE } from "./metrics.js";

export interface WorkerReadinessResult {
  ready: boolean;
  status: "ok" | "degraded" | "unhealthy";
  details?: Record<string, unknown>;
  message?: string;
}

export interface WorkerHealthLoggerLike {
  info(objOrMsg: unknown, msg?: string): void;
  warn(objOrMsg: unknown, msg?: string): void;
  error(objOrMsg: unknown, msg?: string): void;
}

export interface StartWorkerHealthServerOptions {
  service: string;
  port: number;
  host?: string;
  probeTimeoutMs?: number;
  checkReadiness: () => Promise<WorkerReadinessResult>;
  renderMetrics?: () => Promise<string> | string;
  metricsAuthToken?: string;
  logger?: WorkerHealthLoggerLike;
}

export interface WorkerHealthServerHandle {
  server: http.Server;
  getPort: () => number;
  close: () => Promise<void>;
}

const DEFAULT_PROBE_TIMEOUT_MS = 2000;

async function withProbeTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    timer.unref();
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

/**
 * Starts a lightweight HTTP health probe server for background worker containers
 * (`/health`, `/health/ready`, `/health/live`) so Docker/ECS/Kubernetes orchestrators
 * can detect stalled or disconnected workers and restart them automatically.
 */
export async function startWorkerHealthServer(
  options: StartWorkerHealthServerOptions,
): Promise<WorkerHealthServerHandle> {
  const {
    service,
    port,
    host = "0.0.0.0",
    probeTimeoutMs = DEFAULT_PROBE_TIMEOUT_MS,
    checkReadiness,
    renderMetrics,
    metricsAuthToken,
    logger,
  } = options;

  const server = http.createServer((req, res) => {
    const pathname = (req.url ?? "/").split("?")[0];

    if (req.method !== "GET" && req.method !== "HEAD") {
      sendJson(res, 405, {
        status: "error",
        message: "Method Not Allowed",
      });
      return;
    }

    if (pathname === "/metrics" && renderMetrics) {
      if (
        !authorizeMetricsRequest(req.headers.authorization, metricsAuthToken)
      ) {
        sendJson(res, 401, {
          status: "error",
          message: "Unauthorized",
        });
        return;
      }
      void (async () => {
        try {
          const payload = await renderMetrics();
          res.writeHead(200, {
            "Content-Type": PROMETHEUS_CONTENT_TYPE,
            "Cache-Control": "no-store",
            "Content-Length": Buffer.byteLength(payload),
          });
          res.end(req.method === "HEAD" ? undefined : payload);
        } catch (err: unknown) {
          logger?.error(
            { err, service },
            "[WorkerHealth] Failed to render Prometheus metrics",
          );
          sendJson(res, 500, {
            status: "error",
            message: "Failed to render metrics",
          });
        }
      })();
      return;
    }

    if (pathname === "/health/live") {
      sendJson(res, 200, {
        status: "ok",
        service,
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (pathname === "/health" || pathname === "/health/ready") {
      void (async () => {
        try {
          const result = await withProbeTimeout(
            checkReadiness(),
            probeTimeoutMs,
            "Worker readiness probe timed out",
          );
          const statusCode = result.ready ? 200 : 503;
          if (!result.ready) {
            logger?.warn(
              {
                service,
                status: result.status,
                message: result.message,
                details: result.details,
              },
              "[WorkerHealth] Readiness probe reported unhealthy state",
            );
          }
          sendJson(res, statusCode, {
            status: result.status,
            service,
            pid: process.pid,
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
            ...(result.message ? { message: result.message } : {}),
            ...(result.details ? { details: result.details } : {}),
          });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          logger?.error(
            { err, service },
            "[WorkerHealth] Readiness probe threw unexpected error",
          );
          sendJson(res, 503, {
            status: "unhealthy",
            service,
            pid: process.pid,
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
            message,
          });
        }
      })();
      return;
    }

    sendJson(res, 404, {
      status: "error",
      message: "Not Found",
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });

  const address = server.address();
  const boundPort =
    address && typeof address === "object" ? address.port : port;

  logger?.info(
    { service, host, port: boundPort },
    `[WorkerHealth] Listening on http://${host}:${boundPort}/health`,
  );

  return {
    server,
    getPort: () => boundPort,
    close: async () => {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
