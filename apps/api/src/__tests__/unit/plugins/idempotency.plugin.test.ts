import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import { idempotencyPlugin } from "@/plugins/idempotency.plugin.js";
import { redis } from "@/common/redis.js";

describe("Idempotency Plugin Suite (Plan 1.2: Atomic Lock & TTL)", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();

    app = Fastify();

    // Mock tenant context decoration
    app.decorateRequest("tenantId", "tenant-test-123");

    // Register idempotency plugin
    await app.register(idempotencyPlugin);

    // Dummy financial creation endpoint guarded by requireIdempotency
    app.post(
      "/financial-resource",
      { preHandler: [app.requireIdempotency] },
      async (req, reply) => {
        const body = req.body as { amount: number };
        if (body.amount < 0) {
          return reply.status(400).send({ error: "Invalid amount" });
        }
        if (body.amount === 888888) {
          throw new Error("Unhandled database error");
        }
        if (body.amount === 999999) {
          return reply.status(500).send({ error: "Internal Server Error" });
        }
        return reply.status(201).send({
          id: "fin-123",
          amount: body.amount,
          status: "created",
        });
      },
    );

    await app.ready();
  });

  it("returns 400 MISSING_HEADER when Idempotency-Key header is absent", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/financial-resource",
      payload: { amount: 100 },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.error.code).toBe("MISSING_HEADER");
    expect(body.error.message).toContain("Idempotency-Key header is required");
  });

  it("returns 400 MISSING_TENANT when tenant context is missing", async () => {
    const testApp = Fastify();
    testApp.decorateRequest("tenantId", undefined);
    await testApp.register(idempotencyPlugin);
    testApp.post(
      "/test",
      { preHandler: [testApp.requireIdempotency] },
      async (_req, reply) => reply.send({ ok: true }),
    );
    await testApp.ready();

    const response = await testApp.inject({
      method: "POST",
      url: "/test",
      headers: { "Idempotency-Key": "key-123" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("MISSING_TENANT");
  });

  it("returns 409 IN_PROGRESS when atomic acquisition fails and an in-flight request exists", async () => {
    // Simulate atomic acquisition failure (key already exists in Redis)
    vi.mocked(redis.set).mockResolvedValueOnce(null as unknown as "OK");
    vi.mocked(redis.get).mockResolvedValueOnce(
      JSON.stringify({ status: "IN_PROGRESS" }),
    );

    const response = await app.inject({
      method: "POST",
      url: "/financial-resource",
      headers: { "Idempotency-Key": "concurrent-key-1" },
      payload: { amount: 250 },
    });

    expect(response.statusCode).toBe(409);
    const body = response.json();
    expect(body.error.code).toBe("IN_PROGRESS");
    expect(body.error.message).toContain("already in progress");
    expect(redis.set).toHaveBeenCalledWith(
      "idempotency:tenant-test-123:concurrent-key-1",
      JSON.stringify({ status: "IN_PROGRESS" }),
      "EX",
      60,
      "NX",
    );
  });

  it("replays cached response when atomic acquisition fails and DONE record exists", async () => {
    // Simulate atomic acquisition failure (key exists)
    vi.mocked(redis.set).mockResolvedValueOnce(null as unknown as "OK");
    vi.mocked(redis.get).mockResolvedValueOnce(
      JSON.stringify({
        status: "DONE",
        statusCode: 201,
        headers: { "x-custom-header": "test-replayed" },
        body: { id: "fin-replayed", amount: 500, status: "created" },
      }),
    );

    const response = await app.inject({
      method: "POST",
      url: "/financial-resource",
      headers: { "Idempotency-Key": "cached-key-1" },
      payload: { amount: 500 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.headers["x-custom-header"]).toBe("test-replayed");
    expect(response.json()).toEqual({
      id: "fin-replayed",
      amount: 500,
      status: "created",
    });
  });

  it("successfully acquires lock with atomic SET NX EX 60, then caches DONE on completion", async () => {
    vi.mocked(redis.set).mockResolvedValue("OK");

    const response = await app.inject({
      method: "POST",
      url: "/financial-resource",
      headers: { "Idempotency-Key": "new-key-123" },
      payload: { amount: 350 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      id: "fin-123",
      amount: 350,
      status: "created",
    });

    // Verify initial atomic IN_PROGRESS lock acquisition with short 60s TTL
    expect(redis.set).toHaveBeenCalledWith(
      "idempotency:tenant-test-123:new-key-123",
      JSON.stringify({ status: "IN_PROGRESS" }),
      "EX",
      60,
      "NX",
    );

    // Verify onSend hook updated key to DONE with 24h TTL
    expect(redis.set).toHaveBeenCalledWith(
      "idempotency:tenant-test-123:new-key-123",
      expect.stringContaining('"status":"DONE"'),
      "EX",
      86400,
    );
  });

  it("clears IN_PROGRESS lock when request returns 5xx so client can retry safely", async () => {
    vi.mocked(redis.set).mockResolvedValue("OK");

    const response = await app.inject({
      method: "POST",
      url: "/financial-resource",
      headers: { "Idempotency-Key": "server-error-key" },
      payload: { amount: 999999 },
    });

    expect(response.statusCode).toBe(500);
    // Verified lock is removed so client is not blocked
    expect(redis.del).toHaveBeenCalledWith(
      "idempotency:tenant-test-123:server-error-key",
    );
  });

  it("clears IN_PROGRESS lock via onError hook when unhandled exception occurs", async () => {
    vi.mocked(redis.set).mockResolvedValue("OK");

    const response = await app.inject({
      method: "POST",
      url: "/financial-resource",
      headers: { "Idempotency-Key": "unhandled-err-key" },
      payload: { amount: 888888 },
    });

    expect(response.statusCode).toBe(500);
    expect(redis.del).toHaveBeenCalledWith(
      "idempotency:tenant-test-123:unhandled-err-key",
    );
  });

  it("fails open and allows execution if Redis SET encounters connection error", async () => {
    vi.mocked(redis.set).mockRejectedValueOnce(
      new Error("Redis connection timed out"),
    );

    const response = await app.inject({
      method: "POST",
      url: "/financial-resource",
      headers: { "Idempotency-Key": "redis-fail-key" },
      payload: { amount: 150 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().status).toBe("created");
  });
});
