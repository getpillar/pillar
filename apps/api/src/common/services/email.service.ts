import { emailConfig, serverConfig } from "@pillar/config";
import { logger } from "@/common/logger.js";

export interface SendEmailOptions {
  to: string | string[];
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
}

export interface SentEmailRecord extends SendEmailOptions {
  sentAt: Date;
  messageId: string;
}

const MAX_DEV_SENT_EMAIL_BUFFER = 100;

class EmailService {
  private sentEmails: SentEmailRecord[] = [];

  /**
   * Records sent email locally only in test or local development environments.
   * Never retains email bodies/tokens in production or staging memory.
   */
  private recordLocalSentEmail(record: SentEmailRecord): void {
    const nodeEnv = process.env.NODE_ENV;
    if (
      serverConfig.isProd ||
      serverConfig.isStaging ||
      nodeEnv === "production" ||
      nodeEnv === "staging"
    ) {
      return;
    }

    if (!serverConfig.isTest && !serverConfig.isDev && nodeEnv !== "test") {
      return;
    }

    this.sentEmails.push(record);
    if (!serverConfig.isTest && nodeEnv !== "test") {
      while (this.sentEmails.length > MAX_DEV_SENT_EMAIL_BUFFER) {
        this.sentEmails.shift();
      }
    }
  }

  /**
   * Clears the in-memory recorded emails (used in unit/integration tests).
   */
  public clearSentEmails(): void {
    this.sentEmails = [];
  }

  /**
   * Retrieves recorded emails (used for test assertions and debugging).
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
   * Core dispatch method sending via SMTP or local fallback.
   */
  public async sendMail(options: SendEmailOptions): Promise<EmailSendResult> {
    const messageId = `<${Date.now()}.${Math.random().toString(36).substring(2, 9)}@pillar.build>`;
    const from = options.from || emailConfig.from;

    const record: SentEmailRecord = {
      ...options,
      from,
      sentAt: new Date(),
      messageId,
    };

    // If SMTP is configured and we're not in a test environment, attempt network delivery
    if (emailConfig.isConfigured && !serverConfig.isTest) {
      try {
        await this.dispatchSmtp(record);
        this.recordLocalSentEmail(record);
        logger.info(
          `[EmailService] Dispatched email ${messageId} to ${Array.isArray(options.to) ? options.to.join(", ") : options.to}`,
        );
        return { success: true, messageId, mock: false };
      } catch (err) {
        const errorMsg = (err as Error).message;
        logger.error(
          `[EmailService] SMTP delivery failed for ${messageId}: ${errorMsg}`,
        );
        this.recordLocalSentEmail(record);
        return { success: false, messageId, error: errorMsg };
      }
    }

    // Default / Mock / Dev / Test delivery
    this.recordLocalSentEmail(record);
    logger.info(
      `[EmailService] (Local/Test) Simulated email delivery ${messageId} to ${Array.isArray(options.to) ? options.to.join(", ") : options.to} — Subject: "${options.subject}"`,
    );

    return { success: true, messageId, mock: true };
  }

  /**
   * Lightweight SMTP dispatcher using built-in Node sockets when configured.
   */
  private async dispatchSmtp(record: SentEmailRecord): Promise<void> {
    const host = emailConfig.host;
    const port = emailConfig.port;

    if (!host) {
      throw new Error("SMTP host not configured");
    }

    // Dynamic import to avoid holding socket handles in memory when unused
    const net = await import("node:net");
    const tls = await import("node:tls");

    return new Promise((resolve, reject) => {
      const socket = emailConfig.secure
        ? tls.connect({ host, port, rejectUnauthorized: serverConfig.isProd })
        : net.createConnection({ host, port });

      let stage = 0;
      const recipients = Array.isArray(record.to) ? record.to : [record.to];

      socket.setTimeout(10000, () => {
        socket.destroy();
        reject(new Error("SMTP connection timed out"));
      });

      socket.on("error", (err) => {
        reject(err);
      });

      socket.on("data", (chunk) => {
        const response = chunk.toString();
        const code = parseInt(response.slice(0, 3), 10);

        if (code >= 400) {
          socket.end("QUIT\r\n");
          return reject(new Error(`SMTP error (${code}): ${response.trim()}`));
        }

        switch (stage) {
          case 0: // Connected, send EHLO
            socket.write(`EHLO pillar.build\r\n`);
            stage++;
            break;
          case 1: // EHLO response, send AUTH LOGIN or MAIL FROM
            if (emailConfig.user && emailConfig.pass) {
              socket.write(`AUTH LOGIN\r\n`);
              stage = 10;
            } else {
              socket.write(`MAIL FROM:<${record.from}>\r\n`);
              stage = 2;
            }
            break;
          case 10: // AUTH LOGIN username
            socket.write(
              `${Buffer.from(emailConfig.user!).toString("base64")}\r\n`,
            );
            stage = 11;
            break;
          case 11: // AUTH LOGIN password
            socket.write(
              `${Buffer.from(emailConfig.pass!).toString("base64")}\r\n`,
            );
            stage = 12;
            break;
          case 12: // Auth successful, send MAIL FROM
            socket.write(`MAIL FROM:<${record.from}>\r\n`);
            stage = 2;
            break;
          case 2: // MAIL FROM response, send RCPT TO for first recipient
            socket.write(`RCPT TO:<${recipients[0]}>\r\n`);
            stage = 3;
            break;
          case 3: // RCPT TO response, send DATA
            socket.write(`DATA\r\n`);
            stage = 4;
            break;
          case 4: {
            // DATA response, send headers and body
            const headers = [
              `From: ${record.from}`,
              `To: ${recipients.join(", ")}`,
              `Subject: ${record.subject}`,
              `Message-ID: ${record.messageId}`,
              `Date: ${new Date().toUTCString()}`,
              `MIME-Version: 1.0`,
              `Content-Type: text/html; charset=UTF-8`,
              `Content-Transfer-Encoding: 8bit`,
              "",
              record.html || record.text || "",
              ".\r\n",
            ].join("\r\n");

            socket.write(headers);
            stage = 5;
            break;
          }
          case 5: // Message accepted, send QUIT and resolve
            socket.write(`QUIT\r\n`);
            resolve();
            break;
        }
      });
    });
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
