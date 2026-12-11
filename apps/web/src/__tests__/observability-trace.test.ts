import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { api, createBrowserTraceHeaders } from "@/lib/api/core";

type RequestInterceptorCallback = (
  config: Record<string, unknown>,
) => Promise<unknown> | unknown;

describe("OBS-01: Web Client W3C Traceparent & Request ID Propagation", () => {
  const [requestFulfilledHandler] = ((api.interceptors.request.use as Mock).mock
    .calls[0] || []) as [RequestInterceptorCallback];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("generates valid W3C traceparent and UUID requestId", () => {
    const { traceparent, requestId } = createBrowserTraceHeaders();
    expect(traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(requestId.length).toBeGreaterThan(8);
  });

  it("attaches traceparent and X-Request-ID headers to outgoing API requests", async () => {
    const config = {
      method: "get",
      url: "/projects",
      headers: {} as Record<string, string>,
    };

    const result = (await requestFulfilledHandler(config)) as {
      headers: Record<string, string>;
    };

    expect(result.headers.traceparent).toMatch(
      /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/,
    );
    expect(result.headers["X-Request-ID"]).toBeTruthy();
  });

  it("preserves explicit caller-supplied traceparent header", async () => {
    const customTraceparent =
      "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const config = {
      method: "get",
      url: "/projects",
      headers: {
        traceparent: customTraceparent,
      } as Record<string, string>,
    };

    const result = (await requestFulfilledHandler(config)) as {
      headers: Record<string, string>;
    };

    expect(result.headers.traceparent).toBe(customTraceparent);
    expect(result.headers["X-Request-ID"]).toBeTruthy();
  });
});
