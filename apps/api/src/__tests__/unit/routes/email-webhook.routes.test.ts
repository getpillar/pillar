import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import fastifyRawBody from "fastify-raw-body";

const { mockRedis, mockUserFindUnique, mockPrefUpdateMany, mockEmailConfig } =
  vi.hoisted(() => ({
    mockRedis: {
      set: vi.fn().mockResolvedValue("OK"),
      get: vi.fn().mockResolvedValue(null),
      incr: vi.fn().mockResolvedValue(1),
      expire: vi.fn().mockResolvedValue(1),
    },
    mockUserFindUnique: vi.fn(),
    mockPrefUpdateMany: vi.fn().mockResolvedValue({ count: 1 }),
    mockEmailConfig: {
      provider: "smtp" as const,
      host: "smtp.example.com",
      port: 587,
      user: "u",
      pass: "p",
      secure: false,
      requireTls: true,
      pool: true,
      maxConnections: 5,
      resendApiKey: undefined,
      from: "notifications@pillar.build",
      webhookSecret: "test-email-webhook-secret-32-chars!!",
      suppressionTtlSeconds: 7776000,
      isConfigured: true,
    },
  }));

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    emailConfig: mockEmailConfig,
  };
});

vi.mock("@/common/redis.js", () => ({
  redis: mockRedis,
}));

vi.mock("@pillar/database", () => {
  const tx = {
    user: { findUnique: mockUserFindUnique },
    notificationPreference: { updateMany: mockPrefUpdateMany },
  };
  return {
    prisma: tx,
    withSystemRlsBypass: vi.fn(async (fn: (client: typeof tx) => unknown) =>
      fn(tx),
    ),
  };
});

import { emailWebhookRoutes } from "@/modules/notifications/routes/email-webhook.routes.js";
import { getEmailSuppressionKey } from "@/common/services/email.service.js";

function signComposite(secret: string, body: string, tsSec: number): string {
  const hmac = crypto
    .createHmac("sha256", secret)
    .update(`${tsSec}.${body}`)
    .digest("hex");
  return `t=${tsSec},v1=${hmac}`;
}

describe("Email Bounce & Complaint Webhook Routes (POST /email/webhooks)", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockEmailConfig.webhookSecret = "test-email-webhook-secret-32-chars!!";
    mockUserFindUnique.mockResolvedValue({ id: "user-bounced-1" });
    mockPrefUpdateMany.mockResolvedValue({ count: 2 });

    app = Fastify();
    await app.register(fastifyRawBody, {
      field: "rawBody",
      global: false,
      encoding: "utf8",
      runFirst: true,
    });
    await app.register(emailWebhookRoutes, { prefix: "/email" });
    await app.ready();
  });

  it("rejects missing or invalid HMAC signatures with 401 Unauthorized", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/email/webhooks",
      headers: {
        "content-type": "application/json",
        "x-email-signature": "t=1700000000,v1=deadbeef",
      },
      payload: JSON.stringify({
        eventType: "hard_bounce",
        email: "bad@example.com",
      }),
    });

    expect(res.statusCode).toBe(401);
    expect(mockRedis.set).not.toHaveBeenCalled();
  });

  it("rejects replayed webhook timestamps older than 5 minutes with 401", async () => {
    const body = JSON.stringify({
      eventType: "hard_bounce",
      email: "old@example.com",
    });
    const staleTs = Math.floor(Date.now() / 1000) - 600;
    const sig = signComposite(mockEmailConfig.webhookSecret, body, staleTs);

    const res = await app.inject({
      method: "POST",
      url: "/email/webhooks",
      headers: {
        "content-type": "application/json",
        "x-email-signature": sig,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(401);
    expect(mockRedis.set).not.toHaveBeenCalled();
  });

  it("suppresses recipient in Redis and disables email notifications on valid Resend email.bounced webhook", async () => {
    const body = JSON.stringify({
      type: "email.bounced",
      data: {
        email_id: "re_123",
        to: ["BouncedUser@Example.com"],
        bounce: { type: "Permanent", message: "Mailbox does not exist" },
      },
    });
    const nowTs = Math.floor(Date.now() / 1000);
    const sig = signComposite(mockEmailConfig.webhookSecret, body, nowTs);

    const res = await app.inject({
      method: "POST",
      url: "/email/webhooks",
      headers: {
        "content-type": "application/json",
        "x-email-signature": sig,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.data.eventType).toBe("hard_bounce");
    expect(json.data.suppressedEmails).toEqual(["bounceduser@example.com"]);
    expect(json.data.preferencesDisabledCount).toBe(2);

    expect(mockRedis.set).toHaveBeenCalledWith(
      getEmailSuppressionKey("bounceduser@example.com"),
      expect.stringContaining('"eventType":"hard_bounce"'),
      "EX",
      mockEmailConfig.suppressionTtlSeconds,
    );
    expect(mockPrefUpdateMany).toHaveBeenCalledWith({
      where: { userId: "user-bounced-1", emailEnabled: true },
      data: { emailEnabled: false },
    });
  });

  it("suppresses recipients on AWS SES Complaint payload with separate timestamp header", async () => {
    const body = JSON.stringify({
      notificationType: "Complaint",
      complaint: {
        complaintFeedbackType: "abuse",
        complainedRecipients: [{ emailAddress: "complainer@example.com" }],
      },
    });
    const nowTs = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac("sha256", mockEmailConfig.webhookSecret)
      .update(`${nowTs}.${body}`)
      .digest("hex");

    const res = await app.inject({
      method: "POST",
      url: "/email/webhooks",
      headers: {
        "content-type": "application/json",
        "x-email-signature": `sha256=${sig}`,
        "x-email-timestamp": String(nowTs),
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.eventType).toBe("complaint");
    expect(mockRedis.set).toHaveBeenCalledWith(
      getEmailSuppressionKey("complainer@example.com"),
      expect.stringContaining('"eventType":"complaint"'),
      "EX",
      mockEmailConfig.suppressionTtlSeconds,
    );
  });

  it("does NOT suppress recipients on soft_bounce events", async () => {
    const body = JSON.stringify({
      eventType: "soft_bounce",
      email: "temp-full@example.com",
      reason: "Mailbox quota temporarily exceeded",
    });
    const nowTs = Math.floor(Date.now() / 1000);
    const sig = signComposite(mockEmailConfig.webhookSecret, body, nowTs);

    const res = await app.inject({
      method: "POST",
      url: "/email/webhooks",
      headers: {
        "content-type": "application/json",
        "x-email-signature": sig,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.suppressedEmails).toEqual([]);
    expect(mockRedis.set).not.toHaveBeenCalled();
  });
});
