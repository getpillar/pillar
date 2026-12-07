import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { emailConfig, serverConfig } from "@pillar/config";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";

export interface SendEmailOptions {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
  replyTo?: string;
}

export interface NotificationEmailOptions {
  to: string;
  recipientName?: string;
  title: string;
  message: string;
  link?: string;
  priority?: "low" | "normal" | "high" | "urgent";
  tenantId?: string;
  notificationId?: string;
}

export interface PasswordResetEmailOptions {
  to: string;
  recipientName?: string;
  resetToken: string;
}

export interface InvitationEmailOptions {
  to: string;
  recipientName?: string;
  inviterName?: string;
  tenantName: string;
  role: string;
  inviteUrl: string;
  expiresAt?: Date | string;
}

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
  mock?: boolean;
  suppressedRecipients?: string[];
}

export interface SentEmailRecord extends SendEmailOptions {
  sentAt: Date;
  messageId: string;
}

export interface SmtpTransportOverride {
  provider?: "smtp" | "resend";
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  secure?: boolean;
  requireTls?: boolean;
  pool?: boolean;
  maxConnections?: number;
  rejectUnauthorized?: boolean;
  resendApiKey?: string;
}

export const EMAIL_SUPPRESSION_KEY_PREFIX = "email:suppressed:";
const MAX_TEST_SENT_EMAIL_BUFFER = 500;

export function getEmailSuppressionKey(email: string): string {
  return `${EMAIL_SUPPRESSION_KEY_PREFIX}${email.trim().toLowerCase()}`;
}

function normalizeRecipientList(value?: string | string[]): string[] {
  if (!value) {
    return [];
  }
  const items = Array.isArray(value) ? value : [value];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(trimmed);
    }
  }
  return result;
}

class EmailService {
  private sentEmails: SentEmailRecord[] = [];
  private smtpTransporter: Transporter | null = null;
  private smtpTransporterCacheKey: string | null = null;
  private transportOverride: SmtpTransportOverride | null = null;

  /**
   * Overrides transport settings during automated unit/integration tests
   * (e.g. pointing Nodemailer at an ephemeral local SMTP/STARTTLS mock server).
   */
  public setTransportOverrideForTesting(
    override: SmtpTransportOverride | null,
  ): void {
    this.transportOverride = override;
    this.close();
  }

  /**
   * Closes any active pooled Nodemailer SMTP connections during graceful shutdown.
   */
  public close(): void {
    if (this.smtpTransporter) {
      try {
        this.smtpTransporter.close();
      } catch (err) {
        logger.warn({ err }, "[EmailService] Error closing SMTP transporter");
      }
      this.smtpTransporter = null;
      this.smtpTransporterCacheKey = null;
    }
  }

  /**
   * Records sent email locally ONLY in test environments.
   * Never retains email bodies, invitations, or reset tokens in dev/staging/prod memory.
   */
  private recordTestSentEmail(record: SentEmailRecord): void {
    const nodeEnv = process.env.NODE_ENV;
    if (
      serverConfig.isProd ||
      serverConfig.isStaging ||
      serverConfig.isDev ||
      nodeEnv === "production" ||
      nodeEnv === "staging" ||
      nodeEnv === "development"
    ) {
      return;
    }

    if (!serverConfig.isTest && nodeEnv !== "test") {
      return;
    }

    this.sentEmails.push(record);
    while (this.sentEmails.length > MAX_TEST_SENT_EMAIL_BUFFER) {
      this.sentEmails.shift();
    }
  }

  /**
   * Clears the in-memory recorded emails (used in unit/integration tests).
   */
  public clearSentEmails(): void {
    this.sentEmails = [];
  }

  /**
   * Retrieves recorded emails (used for test assertions).
   */
  public getSentEmails(): SentEmailRecord[] {
    return [...this.sentEmails];
  }

  /**
   * Renders a branded HTML email template matching Pillar's Obsidian theme.
   */
  public renderNotificationHtml(options: {
    title: string;
    message: string;
    recipientName?: string;
    link?: string;
    priority?: "low" | "normal" | "high" | "urgent";
  }): string {
    const priority = options.priority || "normal";
    const appUrl = serverConfig.frontendUrl.replace(/\/$/, "");
    const actionUrl = options.link
      ? options.link.startsWith("http")
        ? options.link
        : `${appUrl}${options.link.startsWith("/") ? "" : "/"}${options.link}`
      : `${appUrl}/notifications`;

    const settingsUrl = `${appUrl}/settings/notifications`;

    let currentPriority = {
      bg: "#1E3A8A",
      text: "#93C5FD",
      label: "NOTIFICATION",
    };
    switch (priority) {
      case "urgent":
        currentPriority = { bg: "#7F1D1D", text: "#FCA5A5", label: "URGENT" };
        break;
      case "high":
        currentPriority = {
          bg: "#7C2D12",
          text: "#FDBA74",
          label: "HIGH PRIORITY",
        };
        break;
      case "low":
        currentPriority = { bg: "#27272A", text: "#A1A1AA", label: "INFO" };
        break;
      default:
        break;
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(options.title)}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0A0A0A;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #EDEDED;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #0A0A0A;
      padding: 32px 16px;
      box-sizing: border-box;
    }
    .container {
      max-width: 580px;
      margin: 0 auto;
      background-color: #141414;
      border: 1px solid #262626;
      border-radius: 12px;
      overflow: hidden;
    }
    .header {
      padding: 24px 28px;
      background: linear-gradient(180deg, #1A1A1A 0%, #141414 100%);
      border-bottom: 1px solid #262626;
    }
    .brand {
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: #D4AF37;
      text-transform: uppercase;
      margin: 0;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.05em;
      margin-top: 12px;
    }
    .content {
      padding: 28px;
    }
    .title {
      font-size: 20px;
      font-weight: 600;
      color: #FFFFFF;
      margin: 0 0 16px 0;
      line-height: 1.4;
    }
    .message {
      font-size: 15px;
      line-height: 1.6;
      color: #D4D4D8;
      margin: 0 0 24px 0;
      white-space: pre-wrap;
    }
    .button-wrapper {
      margin: 28px 0 16px 0;
    }
    .button {
      display: inline-block;
      background-color: #A68B5B;
      color: #0A0A0A !important;
      font-weight: 600;
      font-size: 14px;
      padding: 12px 24px;
      border-radius: 8px;
      text-decoration: none;
      text-align: center;
    }
    .footer {
      padding: 20px 28px;
      background-color: #0F0F0F;
      border-top: 1px solid #222222;
      font-size: 12px;
      color: #71717A;
      line-height: 1.5;
    }
    .footer a {
      color: #A68B5B;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <table class="container" cellpadding="0" cellspacing="0" width="100%">
      <tr>
        <td class="header">
          <div class="brand">PILLAR</div>
          <div class="badge" style="background-color: ${currentPriority.bg}; color: ${currentPriority.text};">
            ${currentPriority.label}
          </div>
        </td>
      </tr>
      <tr>
        <td class="content">
          ${options.recipientName ? `<p style="color: #A1A1AA; font-size: 14px; margin: 0 0 12px 0;">Hello ${escapeHtml(options.recipientName)},</p>` : ""}
          <h1 class="title">${escapeHtml(options.title)}</h1>
          <div class="message">${escapeHtml(options.message)}</div>
          <div class="button-wrapper">
            <a href="${actionUrl}" class="button" target="_blank">View Details in Pillar &rarr;</a>
          </div>
        </td>
      </tr>
      <tr>
        <td class="footer">
          This is an automated notification from Pillar Construction Platform.<br>
          Manage your notification preferences or unsubscribe at <a href="${settingsUrl}" target="_blank">Notification Settings</a>.
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
  }

  /**
   * Renders a clean plain-text fallback version.
   */
  public renderNotificationText(options: {
    title: string;
    message: string;
    recipientName?: string;
    link?: string;
    priority?: "low" | "normal" | "high" | "urgent";
  }): string {
    const appUrl = serverConfig.frontendUrl.replace(/\/$/, "");
    const actionUrl = options.link
      ? options.link.startsWith("http")
        ? options.link
        : `${appUrl}${options.link.startsWith("/") ? "" : "/"}${options.link}`
      : `${appUrl}/notifications`;

    const greeting = options.recipientName
      ? `Hello ${options.recipientName},\n\n`
      : "";
    const priorityTag =
      options.priority && options.priority !== "normal"
        ? `[${options.priority.toUpperCase()}] `
        : "";

    return `${greeting}${priorityTag}${options.title}\n\n${options.message}\n\nView details: ${actionUrl}\n\n---\nPillar Construction Platform\nManage notifications: ${appUrl}/settings/notifications`;
  }

  /**
   * High-level helper to render and send a notification email.
   */
  public async sendNotificationEmail(
    options: NotificationEmailOptions,
  ): Promise<EmailSendResult> {
    const subject = `[Pillar] ${options.title}`;
    const html = this.renderNotificationHtml(options);
    const text = this.renderNotificationText(options);

    return this.sendMail({
      to: options.to,
      subject,
      html,
      text,
    });
  }

  /**
   * Renders a branded HTML email template for password reset.
   */
  public renderPasswordResetHtml(options: PasswordResetEmailOptions): string {
    const appUrl = (
      serverConfig.frontendUrl || "http://localhost:3000"
    ).replace(/\/$/, "");
    const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(options.resetToken)}`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your Password</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0A0A0A;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #EDEDED;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #0A0A0A;
      padding: 32px 16px;
      box-sizing: border-box;
    }
    .container {
      max-width: 580px;
      margin: 0 auto;
      background-color: #141414;
      border: 1px solid #262626;
      border-radius: 12px;
      overflow: hidden;
    }
    .header {
      padding: 24px 28px;
      background: linear-gradient(180deg, #1A1A1A 0%, #141414 100%);
      border-bottom: 1px solid #262626;
    }
    .brand {
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: #D4AF37;
      text-transform: uppercase;
      margin: 0;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.05em;
      margin-top: 12px;
      background-color: #1E3A8A;
      color: #93C5FD;
    }
    .content {
      padding: 28px;
    }
    .title {
      font-size: 20px;
      font-weight: 600;
      color: #FFFFFF;
      margin: 0 0 16px 0;
      line-height: 1.4;
    }
    .message {
      font-size: 15px;
      line-height: 1.6;
      color: #D4D4D8;
      margin: 0 0 24px 0;
    }
    .button-wrapper {
      margin: 28px 0 24px 0;
    }
    .button {
      display: inline-block;
      background-color: #A68B5B;
      color: #0A0A0A !important;
      font-weight: 600;
      font-size: 14px;
      padding: 12px 24px;
      border-radius: 8px;
      text-decoration: none;
      text-align: center;
    }
    .security-note {
      font-size: 13px;
      color: #A1A1AA;
      line-height: 1.5;
      padding: 16px;
      background-color: #1A1A1A;
      border-left: 3px solid #A68B5B;
      border-radius: 0 6px 6px 0;
      margin: 24px 0;
    }
    .fallback-url {
      font-size: 12px;
      color: #71717A;
      word-break: break-all;
      margin-top: 16px;
    }
    .footer {
      padding: 20px 28px;
      background-color: #0F0F0F;
      border-top: 1px solid #222222;
      font-size: 12px;
      color: #71717A;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <table class="container" cellpadding="0" cellspacing="0" width="100%">
      <tr>
        <td class="header">
          <div class="brand">PILLAR</div>
          <div class="badge">SECURITY NOTIFICATION</div>
        </td>
      </tr>
      <tr>
        <td class="content">
          ${options.recipientName ? `<p style="color: #A1A1AA; font-size: 14px; margin: 0 0 12px 0;">Hello ${escapeHtml(options.recipientName)},</p>` : ""}
          <h1 class="title">Reset Your Password</h1>
          <p class="message">
            We received a request to reset the password for your Pillar account. Click the button below to choose a new password.
          </p>
          <div class="button-wrapper">
            <a href="${resetUrl}" class="button" target="_blank">Reset Password &rarr;</a>
          </div>
          <div class="security-note">
            <strong>Security Notice:</strong> This link is single-use and will expire in <strong>60 minutes</strong>.<br>
            If you did not request a password reset, you can safely ignore this email — your account remains secure.
          </div>
          <p class="fallback-url">
            If the button doesn't work, copy and paste this link into your browser:<br>
            <a href="${resetUrl}" style="color: #A68B5B; text-decoration: underline;">${escapeHtml(resetUrl)}</a>
          </p>
        </td>
      </tr>
      <tr>
        <td class="footer">
          This is an automated security message from Pillar Construction Platform.<br>
          For assistance, contact your workspace administrator or support@pillar.build.
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
  }

  /**
   * Renders a clean plain-text fallback for password reset.
   */
  public renderPasswordResetText(options: PasswordResetEmailOptions): string {
    const appUrl = (
      serverConfig.frontendUrl || "http://localhost:3000"
    ).replace(/\/$/, "");
    const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(options.resetToken)}`;
    const greeting = options.recipientName
      ? `Hello ${options.recipientName},\n\n`
      : "";

    return `${greeting}Reset Your Password\n\nWe received a request to reset the password for your Pillar account.\n\nTo choose a new password, visit the link below:\n${resetUrl}\n\nSecurity Notice:\n- This link is single-use and expires in 60 minutes.\n- If you did not request this reset, you can safely ignore this email.\n\n---\nPillar Construction Platform`;
  }

  /**
   * Helper to render and dispatch a password reset email.
   */
  public async sendPasswordResetEmail(
    options: PasswordResetEmailOptions,
  ): Promise<EmailSendResult> {
    const subject = "[Pillar] Reset Your Password";
    const html = this.renderPasswordResetHtml(options);
    const text = this.renderPasswordResetText(options);

    return this.sendMail({
      to: options.to,
      subject,
      html,
      text,
    });
  }

  /**
   * Renders a branded HTML email template for workspace invitations.
   */
  public renderInvitationHtml(options: InvitationEmailOptions): string {
    const inviterDisplay = options.inviterName
      ? `<strong>${escapeHtml(options.inviterName)}</strong> has`
      : "A team member has";

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invitation to Join ${escapeHtml(options.tenantName)}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0A0A0A;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #EDEDED;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #0A0A0A;
      padding: 32px 16px;
      box-sizing: border-box;
    }
    .container {
      max-width: 580px;
      margin: 0 auto;
      background-color: #141414;
      border: 1px solid #262626;
      border-radius: 12px;
      overflow: hidden;
    }
    .header {
      padding: 24px 28px;
      background: linear-gradient(180deg, #1A1A1A 0%, #141414 100%);
      border-bottom: 1px solid #262626;
    }
    .brand {
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: #D4AF37;
      text-transform: uppercase;
      margin: 0;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.05em;
      margin-top: 12px;
      background-color: #064E3B;
      color: #6EE7B7;
    }
    .content {
      padding: 28px;
    }
    .title {
      font-size: 20px;
      font-weight: 600;
      color: #FFFFFF;
      margin: 0 0 16px 0;
      line-height: 1.4;
    }
    .message {
      font-size: 15px;
      line-height: 1.6;
      color: #D4D4D8;
      margin: 0 0 24px 0;
    }
    .button-wrapper {
      margin: 28px 0 24px 0;
    }
    .button {
      display: inline-block;
      background-color: #A68B5B;
      color: #0A0A0A !important;
      font-weight: 600;
      font-size: 14px;
      padding: 12px 24px;
      border-radius: 8px;
      text-decoration: none;
      text-align: center;
    }
    .security-note {
      font-size: 13px;
      color: #A1A1AA;
      line-height: 1.5;
      padding: 16px;
      background-color: #1A1A1A;
      border-left: 3px solid #A68B5B;
      border-radius: 0 6px 6px 0;
      margin: 24px 0;
    }
    .fallback-url {
      font-size: 12px;
      color: #71717A;
      word-break: break-all;
      margin-top: 16px;
    }
    .footer {
      padding: 20px 28px;
      background-color: #0F0F0F;
      border-top: 1px solid #222222;
      font-size: 12px;
      color: #71717A;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <table class="container" cellpadding="0" cellspacing="0" width="100%">
      <tr>
        <td class="header">
          <div class="brand">PILLAR</div>
          <div class="badge">TEAM INVITATION</div>
        </td>
      </tr>
      <tr>
        <td class="content">
          ${options.recipientName ? `<p style="color: #A1A1AA; font-size: 14px; margin: 0 0 12px 0;">Hello ${escapeHtml(options.recipientName)},</p>` : ""}
          <h1 class="title">Join ${escapeHtml(options.tenantName)}</h1>
          <p class="message">
            ${inviterDisplay} invited you to join the <strong>${escapeHtml(options.tenantName)}</strong> team on Pillar as a <strong>${escapeHtml(options.role)}</strong>.
          </p>
          <div class="button-wrapper">
            <a href="${escapeHtml(options.inviteUrl)}" class="button" target="_blank">Accept Invitation &rarr;</a>
          </div>
          <div class="security-note">
            <strong>Invitation Details:</strong> This invitation was sent to <strong>${escapeHtml(options.to)}</strong> and will expire in <strong>7 days</strong>.<br>
            If you were not expecting this invitation, you can safely ignore this email.
          </div>
          <p class="fallback-url">
            If the button doesn't work, copy and paste this link into your browser:<br>
            <a href="${escapeHtml(options.inviteUrl)}" style="color: #A68B5B; text-decoration: underline;">${escapeHtml(options.inviteUrl)}</a>
          </p>
        </td>
      </tr>
      <tr>
        <td class="footer">
          This is an automated invitation from Pillar Construction Platform.<br>
          For assistance, contact your workspace administrator or support@pillar.build.
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
  }

  /**
   * Renders a clean plain-text fallback for workspace invitations.
   */
  public renderInvitationText(options: InvitationEmailOptions): string {
    const greeting = options.recipientName
      ? `Hello ${options.recipientName},\n\n`
      : "";
    const inviter = options.inviterName || "A team member";

    return `${greeting}Join ${options.tenantName} on Pillar\n\n${inviter} has invited you to join the ${options.tenantName} team on Pillar as a ${options.role}.\n\nTo accept this invitation and set up your account, visit the link below:\n${options.inviteUrl}\n\nNotice:\n- This invitation was sent to ${options.to} and expires in 7 days.\n- If you were not expecting this invitation, you can safely ignore this email.\n\n---\nPillar Construction Platform`;
  }

  /**
   * Helper to render and dispatch a workspace invitation email.
   */
  public async sendInvitationEmail(
    options: InvitationEmailOptions,
  ): Promise<EmailSendResult> {
    const subject = `[Pillar] You've been invited to join ${options.tenantName}`;
    const html = this.renderInvitationHtml(options);
    const text = this.renderInvitationText(options);

    return this.sendMail({
      to: options.to,
      subject,
      html,
      text,
    });
  }

  /**
   * Filters out recipients suppressed due to prior hard bounces or spam complaints.
   * Fails open if Redis is temporarily unavailable so critical emails aren't blocked.
   */
  private async filterSuppressedRecipients(
    recipients: string[],
  ): Promise<{ allowed: string[]; suppressed: string[] }> {
    if (recipients.length === 0) {
      return { allowed: [], suppressed: [] };
    }

    const redisStatus = (redis as { status?: string }).status;
    if (
      redisStatus !== "ready" &&
      redisStatus !== "connect" &&
      typeof redis.mget !== "function"
    ) {
      return { allowed: recipients, suppressed: [] };
    }

    try {
      const keys = recipients.map((addr) => getEmailSuppressionKey(addr));
      const values = await redis.mget(...keys);
      const allowed: string[] = [];
      const suppressed: string[] = [];

      recipients.forEach((addr, idx) => {
        // eslint-disable-next-line security/detect-object-injection
        if (values[idx]) {
          suppressed.push(addr);
        } else {
          allowed.push(addr);
        }
      });

      return { allowed, suppressed };
    } catch (err) {
      logger.warn(
        { err },
        "[EmailService] Suppression lookup failed; failing open for delivery",
      );
      return { allowed: recipients, suppressed: [] };
    }
  }

  /**
   * Core dispatch method sending via Nodemailer SMTP (with STARTTLS + pooling),
   * Resend HTTP API, or local test mock capture when unconfigured / in test mode.
   */
  public async sendMail(options: SendEmailOptions): Promise<EmailSendResult> {
    const generatedMessageId = `<${Date.now()}.${Math.random().toString(36).substring(2, 9)}@pillar.build>`;
    const from = options.from || emailConfig.from;

    const rawTo = normalizeRecipientList(options.to);
    const rawCc = normalizeRecipientList(options.cc);
    const rawBcc = normalizeRecipientList(options.bcc);

    const record: SentEmailRecord = {
      ...options,
      from,
      sentAt: new Date(),
      messageId: generatedMessageId,
    };

    const override = this.transportOverride;
    const provider = override?.provider ?? emailConfig.provider;
    const isTransportConfigured = override
      ? provider === "resend"
        ? Boolean(override.resendApiKey)
        : Boolean(override.host)
      : emailConfig.isConfigured;

    const shouldAttemptNetworkDelivery =
      Boolean(override) || (isTransportConfigured && !serverConfig.isTest);

    if (shouldAttemptNetworkDelivery) {
      const [toFilter, ccFilter, bccFilter] = await Promise.all([
        this.filterSuppressedRecipients(rawTo),
        this.filterSuppressedRecipients(rawCc),
        this.filterSuppressedRecipients(rawBcc),
      ]);

      const suppressedRecipients = [
        ...toFilter.suppressed,
        ...ccFilter.suppressed,
        ...bccFilter.suppressed,
      ];

      if (suppressedRecipients.length > 0) {
        logger.warn(
          { suppressedRecipients, subject: options.subject },
          "[EmailService] Skipping suppressed recipient(s) due to prior hard bounce or complaint",
        );
      }

      if (
        toFilter.allowed.length === 0 &&
        ccFilter.allowed.length === 0 &&
        bccFilter.allowed.length === 0
      ) {
        return {
          success: true,
          messageId: generatedMessageId,
          mock: false,
          suppressedRecipients,
        };
      }

      const filteredRecord: SentEmailRecord = {
        ...record,
        to: toFilter.allowed,
        ...(ccFilter.allowed.length > 0 ? { cc: ccFilter.allowed } : {}),
        ...(bccFilter.allowed.length > 0 ? { bcc: bccFilter.allowed } : {}),
      };

      try {
        const externalMessageId =
          provider === "resend"
            ? await this.dispatchResend(filteredRecord, override)
            : await this.dispatchSmtp(filteredRecord, override);

        const finalMessageId = externalMessageId || generatedMessageId;
        this.recordTestSentEmail({
          ...filteredRecord,
          messageId: finalMessageId,
        });

        logger.info(
          {
            provider,
            messageId: finalMessageId,
            recipientCount:
              toFilter.allowed.length +
              ccFilter.allowed.length +
              bccFilter.allowed.length,
          },
          "[EmailService] Dispatched email successfully",
        );

        return {
          success: true,
          messageId: finalMessageId,
          mock: false,
          ...(suppressedRecipients.length > 0 ? { suppressedRecipients } : {}),
        };
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        logger.error(
          { err, provider, messageId: generatedMessageId },
          `[EmailService] ${provider.toUpperCase()} delivery failed: ${errorMsg}`,
        );
        return {
          success: false,
          messageId: generatedMessageId,
          error: errorMsg,
          ...(suppressedRecipients.length > 0 ? { suppressedRecipients } : {}),
        };
      }
    }

    // Default / Mock / Dev / Test delivery
    this.recordTestSentEmail(record);
    logger.info(
      `[EmailService] (Local/Test) Simulated email delivery ${generatedMessageId} to ${rawTo.join(", ")} — Subject: "${options.subject}"`,
    );

    return { success: true, messageId: generatedMessageId, mock: true };
  }

  private getOrCreateSmtpTransporter(
    override?: SmtpTransportOverride | null,
  ): Transporter {
    const host = override?.host ?? emailConfig.host;
    if (!host) {
      throw new Error("SMTP host not configured");
    }

    const port = override?.port ?? emailConfig.port;
    const secure = override?.secure ?? emailConfig.secure;
    const requireTls = override?.requireTls ?? emailConfig.requireTls;
    const pool = override?.pool ?? emailConfig.pool;
    const maxConnections =
      override?.maxConnections ?? emailConfig.maxConnections;
    const user = override?.user ?? emailConfig.user;
    const pass = override?.pass ?? emailConfig.pass;
    const rejectUnauthorized =
      override?.rejectUnauthorized ??
      (serverConfig.isProd || serverConfig.isStaging);

    const cacheKey = `${host}:${port}:${secure}:${requireTls}:${pool}:${maxConnections}:${user || ""}:${rejectUnauthorized}`;

    if (this.smtpTransporter && this.smtpTransporterCacheKey === cacheKey) {
      return this.smtpTransporter;
    }

    this.close();

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS: !secure && requireTls,
      pool,
      maxConnections,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      tls: {
        rejectUnauthorized,
      },
      ...(user && pass ? { auth: { user, pass } } : {}),
    });

    this.smtpTransporter = transporter;
    this.smtpTransporterCacheKey = cacheKey;
    return transporter;
  }

  /**
   * Dispatches email via Nodemailer with proper STARTTLS negotiation, connection pooling,
   * MIME encoding, and full multi-recipient (to, cc, bcc) RCPT TO delivery.
   */
  private async dispatchSmtp(
    record: SentEmailRecord,
    override?: SmtpTransportOverride | null,
  ): Promise<string> {
    const transporter = this.getOrCreateSmtpTransporter(override);
    const info = await transporter.sendMail({
      from: record.from,
      to: record.to,
      cc: record.cc,
      bcc: record.bcc,
      replyTo: record.replyTo,
      subject: record.subject,
      text: record.text,
      html: record.html,
      messageId: record.messageId,
    });
    return info.messageId;
  }

  /**
   * Dispatches email via the Resend HTTPS transactional email API.
   */
  private async dispatchResend(
    record: SentEmailRecord,
    override?: SmtpTransportOverride | null,
  ): Promise<string> {
    const apiKey = override?.resendApiKey ?? emailConfig.resendApiKey;
    if (!apiKey) {
      throw new Error("RESEND_API_KEY is not configured");
    }

    const to = normalizeRecipientList(record.to);
    const cc = normalizeRecipientList(record.cc);
    const bcc = normalizeRecipientList(record.bcc);

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: record.from,
        to,
        ...(cc.length > 0 ? { cc } : {}),
        ...(bcc.length > 0 ? { bcc } : {}),
        ...(record.replyTo ? { reply_to: record.replyTo } : {}),
        subject: record.subject,
        ...(record.html ? { html: record.html } : {}),
        ...(record.text ? { text: record.text } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Resend API error (${response.status}): ${errorText || response.statusText}`,
      );
    }

    const data = (await response.json()) as { id?: string };
    return data.id || record.messageId;
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export const emailService = new EmailService();
