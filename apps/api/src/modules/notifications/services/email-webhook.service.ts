import crypto from "node:crypto";
import { emailConfig } from "@pillar/config";
import { withSystemRlsBypass } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { getEmailSuppressionKey } from "@/common/services/email.service.js";
import { logger } from "@/common/logger.js";

export type NormalizedEmailEventType =
  | "hard_bounce"
  | "soft_bounce"
  | "complaint"
  | "delivered";

export interface NormalizedEmailWebhookEvent {
  eventType: NormalizedEmailEventType;
  emails: string[];
  reason?: string;
  provider: string;
  messageId?: string;
}

export interface ProcessEmailWebhookParams {
  signature?: string | string[];
  timestamp?: string | string[];
  rawBody?: string | Buffer;
  secretOverride?: string;
}

export interface ProcessEmailWebhookResult {
  processed: boolean;
  eventType: NormalizedEmailEventType;
  suppressedEmails: string[];
  preferencesDisabledCount: number;
}

const MAX_REPLAY_AGE_SECONDS = 300; // 5-minute replay window

function getSingleHeader(value?: string | string[]): string | undefined {
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

function timingSafeCompareHex(expectedHex: string, actualHex: string): boolean {
  const normalizedExpected = expectedHex.trim().toLowerCase();
  const normalizedActual = actualHex.trim().toLowerCase();
  if (
    !/^[0-9a-f]+$/.test(normalizedExpected) ||
    !/^[0-9a-f]+$/.test(normalizedActual) ||
    normalizedExpected.length !== normalizedActual.length
  ) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(normalizedExpected, "hex"),
    Buffer.from(normalizedActual, "hex"),
  );
}

/**
 * Verifies HMAC-SHA256 webhook signature and enforces a 5-minute replay timestamp window.
 * Supports:
 * 1. Composite header: `t=<unix_seconds>,v1=<hex_hmac_of_t.rawBody>`
 * 2. Separate timestamp header (`x-webhook-timestamp` / `x-email-timestamp`) + `sha256=<hex>` or `<hex>` HMAC over `timestamp.rawBody` (or `rawBody`)
 */
export function verifyEmailWebhookSignature(params: {
  rawBody: string | Buffer;
  secret: string;
  signatureHeader?: string;
  timestampHeader?: string;
  nowMs?: number;
}): boolean {
  const { rawBody, secret, signatureHeader, timestampHeader } = params;
  const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);

  if (!signatureHeader || !secret) {
    return false;
  }

  const bodyStr =
    typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const trimmedSig = signatureHeader.trim();

  // Case 1: Composite `t=...,v1=...`
  if (trimmedSig.includes("t=") && trimmedSig.includes("v1=")) {
    const parts = Object.fromEntries(
      trimmedSig.split(",").map((kv) => {
        const idx = kv.indexOf("=");
        return idx === -1
          ? [kv.trim(), ""]
          : [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()];
      }),
    );
    const ts = Number.parseInt(parts.t ?? "", 10);
    const v1 = parts.v1 ?? "";
    if (
      !Number.isFinite(ts) ||
      Math.abs(nowSeconds - ts) > MAX_REPLAY_AGE_SECONDS
    ) {
      return false;
    }
    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${ts}.${bodyStr}`)
      .digest("hex");
    return timingSafeCompareHex(expected, v1);
  }

  // Case 2: Separate timestamp header + hex signature
  if (!timestampHeader) {
    return false;
  }
  const ts = Number.parseInt(timestampHeader.trim(), 10);
  if (
    !Number.isFinite(ts) ||
    Math.abs(nowSeconds - ts) > MAX_REPLAY_AGE_SECONDS
  ) {
    return false;
  }

  const hexSig = trimmedSig.replace(/^(sha256|v1)=/i, "");
  const expectedWithTs = crypto
    .createHmac("sha256", secret)
    .update(`${ts}.${bodyStr}`)
    .digest("hex");
  if (timingSafeCompareHex(expectedWithTs, hexSig)) {
    return true;
  }

  const expectedRaw = crypto
    .createHmac("sha256", secret)
    .update(bodyStr)
    .digest("hex");
  return timingSafeCompareHex(expectedRaw, hexSig);
}

/**
 * Normalizes canonical Pillar, Resend, or AWS SES bounce/complaint payloads.
 */
export function normalizeEmailWebhookPayload(
  payload: unknown,
): NormalizedEmailWebhookEvent | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const obj = payload as Record<string, unknown>;

  // 1. Canonical Pillar payload
  if (typeof obj.eventType === "string") {
    const allowed = new Set<string>([
      "hard_bounce",
      "soft_bounce",
      "complaint",
      "delivered",
    ]);
    if (!allowed.has(obj.eventType)) {
      return null;
    }
    const rawEmails = Array.isArray(obj.email)
      ? obj.email
      : typeof obj.email === "string"
        ? [obj.email]
        : [];
    const emails = rawEmails
      .filter((e): e is string => typeof e === "string" && e.includes("@"))
      .map((e) => e.trim().toLowerCase());
    if (emails.length === 0) return null;

    return {
      eventType: obj.eventType as NormalizedEmailEventType,
      emails,
      reason: typeof obj.reason === "string" ? obj.reason : undefined,
      provider: typeof obj.provider === "string" ? obj.provider : "pillar",
      messageId: typeof obj.messageId === "string" ? obj.messageId : undefined,
    };
  }

  // 2. Resend webhook payload: { type: "email.bounced" | "email.complained" | "email.delivered", data: { to: [...], ... } }
  if (
    typeof obj.type === "string" &&
    obj.data &&
    typeof obj.data === "object"
  ) {
    const data = obj.data as Record<string, unknown>;
    const toList = Array.isArray(data.to)
      ? data.to
          .filter((e): e is string => typeof e === "string" && e.includes("@"))
          .map((e) => e.trim().toLowerCase())
      : [];
    if (toList.length === 0) return null;

    let eventType: NormalizedEmailEventType | null = null;
    let reason: string | undefined;
    if (obj.type === "email.bounced") {
      const bounce =
        data.bounce && typeof data.bounce === "object"
          ? (data.bounce as Record<string, unknown>)
          : undefined;
      eventType =
        bounce?.type === "Transient" || bounce?.type === "soft"
          ? "soft_bounce"
          : "hard_bounce";
      reason = typeof bounce?.message === "string" ? bounce.message : "bounced";
    } else if (obj.type === "email.complained") {
      eventType = "complaint";
      reason = "spam_complaint";
    } else if (obj.type === "email.delivered") {
      eventType = "delivered";
    }

    if (!eventType) return null;

    return {
      eventType,
      emails: toList,
      reason,
      provider: "resend",
      messageId: typeof data.email_id === "string" ? data.email_id : undefined,
    };
  }

  // 3. AWS SES notification payload
  if (typeof obj.notificationType === "string") {
    if (
      obj.notificationType === "Bounce" &&
      obj.bounce &&
      typeof obj.bounce === "object"
    ) {
      const bounce = obj.bounce as Record<string, unknown>;
      const recipients = Array.isArray(bounce.bouncedRecipients)
        ? bounce.bouncedRecipients
            .map((r) =>
              r && typeof r === "object"
                ? (r as Record<string, unknown>).emailAddress
                : undefined,
            )
            .filter(
              (e): e is string => typeof e === "string" && e.includes("@"),
            )
            .map((e) => e.trim().toLowerCase())
        : [];
      if (recipients.length === 0) return null;

      return {
        eventType:
          bounce.bounceType === "Transient" ? "soft_bounce" : "hard_bounce",
        emails: recipients,
        reason:
          typeof bounce.bounceSubType === "string"
            ? bounce.bounceSubType
            : "ses_bounce",
        provider: "ses",
      };
    }

    if (
      obj.notificationType === "Complaint" &&
      obj.complaint &&
      typeof obj.complaint === "object"
    ) {
      const complaint = obj.complaint as Record<string, unknown>;
      const recipients = Array.isArray(complaint.complainedRecipients)
        ? complaint.complainedRecipients
            .map((r) =>
              r && typeof r === "object"
                ? (r as Record<string, unknown>).emailAddress
                : undefined,
            )
            .filter(
              (e): e is string => typeof e === "string" && e.includes("@"),
            )
            .map((e) => e.trim().toLowerCase())
        : [];
      if (recipients.length === 0) return null;

      return {
        eventType: "complaint",
        emails: recipients,
        reason:
          typeof complaint.complaintFeedbackType === "string"
            ? complaint.complaintFeedbackType
            : "ses_complaint",
        provider: "ses",
      };
    }
  }

  return null;
}

export async function processEmailWebhook(
  params: ProcessEmailWebhookParams,
): Promise<ProcessEmailWebhookResult> {
  const secret = params.secretOverride ?? emailConfig.webhookSecret;
  if (!secret || !params.rawBody) {
    throw new Error("UNAUTHORIZED");
  }

  const signatureHeader = getSingleHeader(params.signature);
  const timestampHeader = getSingleHeader(params.timestamp);

  const isValid = verifyEmailWebhookSignature({
    rawBody: params.rawBody,
    secret,
    signatureHeader,
    timestampHeader,
  });

  if (!isValid) {
    throw new Error("UNAUTHORIZED");
  }

  let parsedBody: unknown;
  try {
    const bodyStr =
      typeof params.rawBody === "string"
        ? params.rawBody
        : params.rawBody.toString("utf8");
    parsedBody = JSON.parse(bodyStr);
  } catch {
    throw new Error("BAD_REQUEST");
  }

  const event = normalizeEmailWebhookPayload(parsedBody);
  if (!event) {
    throw new Error("BAD_REQUEST");
  }

  const suppressedEmails: string[] = [];
  let preferencesDisabledCount = 0;

  if (event.eventType === "hard_bounce" || event.eventType === "complaint") {
    const ttlSeconds = emailConfig.suppressionTtlSeconds;

    for (const email of event.emails) {
      const record = JSON.stringify({
        email,
        eventType: event.eventType,
        reason: event.reason || event.eventType,
        provider: event.provider,
        messageId: event.messageId,
        recordedAt: new Date().toISOString(),
      });

      await redis.set(getEmailSuppressionKey(email), record, "EX", ttlSeconds);
      suppressedEmails.push(email);

      try {
        const disabled = await withSystemRlsBypass(async (tx) => {
          const user = await tx.user.findUnique({
            where: { email },
            select: { id: true },
          });
          if (!user) return 0;
          const updated = await tx.notificationPreference.updateMany({
            where: { userId: user.id, emailEnabled: true },
            data: { emailEnabled: false },
          });
          return updated.count;
        });
        preferencesDisabledCount += disabled;
      } catch (dbErr) {
        logger.warn(
          { err: dbErr, email, eventType: event.eventType },
          "[EmailWebhook] Failed to disable NotificationPreference for bounced/complained user",
        );
      }
    }

    logger.warn(
      {
        eventType: event.eventType,
        provider: event.provider,
        suppressedEmails,
        preferencesDisabledCount,
      },
      "[EmailWebhook] Suppressed recipient(s) after hard bounce or complaint",
    );
  } else {
    logger.info(
      {
        eventType: event.eventType,
        provider: event.provider,
        emails: event.emails,
      },
      "[EmailWebhook] Processed non-suppressing email delivery event",
    );
  }

  return {
    processed: true,
    eventType: event.eventType,
    suppressedEmails,
    preferencesDisabledCount,
  };
}
