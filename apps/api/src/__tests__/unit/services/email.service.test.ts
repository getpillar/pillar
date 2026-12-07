import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import net from "node:net";
import tls from "node:tls";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { PrismaClient } from "@pillar/database";
import { envSchema } from "@pillar/config";
import {
  emailService,
  getEmailSuppressionKey,
} from "@/common/services/email.service.js";
import { processNotificationsWork } from "@/common/integrations/notifications.js";
import { notificationsQueue } from "@/common/queues.js";

vi.mock("@/common/queues.js", () => ({
  notificationsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-1" }),
    addBulk: vi.fn().mockResolvedValue([{ id: "job-1" }]),
  },
}));

const { mockRedis } = vi.hoisted(() => ({
  mockRedis: {
    status: "ready",
    publish: vi.fn().mockResolvedValue(1),
    mget: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/common/redis.js", () => ({
  redis: mockRedis,
}));

describe("EmailService & Email Notification Delivery Suite", () => {
  beforeEach(() => {
    emailService.setTransportOverrideForTesting(null);
    emailService.clearSentEmails();
    vi.clearAllMocks();
    mockRedis.mget.mockImplementation(async (...keys: string[]) =>
      keys.map(() => null),
    );
  });

  afterEach(() => {
    emailService.setTransportOverrideForTesting(null);
  });

  describe("Template Rendering", () => {
    it("should render Obsidian branded HTML email with CTA link and recipient greeting", () => {
      const html = emailService.renderNotificationHtml({
        title: "New RFI Assigned: #RFI-042",
        message: "Architect requested structural load details for Section C.",
        recipientName: "Alex Architect",
        link: "/projects/proj-123/rfis/rfi-042",
        priority: "high",
      });

      expect(html).toContain("PILLAR");
      expect(html).toContain("HIGH PRIORITY");
      expect(html).toContain("Hello Alex Architect,");
      expect(html).toContain("New RFI Assigned: #RFI-042");
      expect(html).toContain(
        "Architect requested structural load details for Section C.",
      );
      expect(html).toContain("View Details in Pillar");
      expect(html).toContain("/projects/proj-123/rfis/rfi-042");
      expect(html).toContain("Notification Settings");
    });

    it("should escape HTML entities to prevent XSS in email clients", () => {
      const html = emailService.renderNotificationHtml({
        title: "<script>alert('xss')</script> Critical Alert",
        message: "Check balance < $1,000 & review 'urgent' items",
        priority: "urgent",
      });

      expect(html).not.toContain("<script>");
      expect(html).toContain(
        "&lt;script&gt;alert(&#039;xss&#039;)&lt;/script&gt;",
      );
      expect(html).toContain("&lt; $1,000 &amp; review &#039;urgent&#039;");
      expect(html).toContain("URGENT");
    });

    it("should render clean plain text fallback", () => {
      const text = emailService.renderNotificationText({
        title: "Concrete Pour Inspection Scheduled",
        message: "Pour is scheduled for 06:00 AM tomorrow at Grid Line 4.",
        recipientName: "Sarah Superintendent",
        link: "/inspections/ins-101",
        priority: "normal",
      });

      expect(text).toContain("Hello Sarah Superintendent,");
      expect(text).toContain("Concrete Pour Inspection Scheduled");
      expect(text).toContain(
        "Pour is scheduled for 06:00 AM tomorrow at Grid Line 4.",
      );
      expect(text).toContain(
        "View details: http://localhost:3000/inspections/ins-101",
      );
      expect(text).toContain(
        "Manage notifications: http://localhost:3000/settings/notifications",
      );
    });

    it("should render Obsidian branded HTML password reset email with CTA button and expiration note", () => {
      const html = emailService.renderPasswordResetHtml({
        to: "builder@pillar.build",
        recipientName: "Bob Builder",
        resetToken: "secure-random-reset-token-456",
      });

      expect(html).toContain("PILLAR");
      expect(html).toContain("SECURITY NOTIFICATION");
      expect(html).toContain("Hello Bob Builder,");
      expect(html).toContain("Reset Your Password");
      expect(html).toContain("Reset Password &rarr;");
      expect(html).toContain(
        "/reset-password?token=secure-random-reset-token-456",
      );
      expect(html).toContain("60 minutes");
      expect(html).toContain("safely ignore this email");
    });

    it("should render clean plain text password reset fallback", () => {
      const text = emailService.renderPasswordResetText({
        to: "builder@pillar.build",
        recipientName: "Bob Builder",
        resetToken: "secure-random-reset-token-456",
      });

      expect(text).toContain("Hello Bob Builder,");
      expect(text).toContain("Reset Your Password");
      expect(text).toContain(
        "http://localhost:3000/reset-password?token=secure-random-reset-token-456",
      );
      expect(text).toContain("expires in 60 minutes");
      expect(text).toContain("safely ignore this email");
    });

    it("should render Obsidian branded HTML invitation email with CTA button and expiry details", () => {
      const html = emailService.renderInvitationHtml({
        to: "newbie@acme-builders.com",
        recipientName: "Alice Smith",
        inviterName: "John Contractor",
        tenantName: "Acme Construction",
        role: "PROJECT_MANAGER",
        inviteUrl: "http://localhost:3000/invite/mock-secret-token",
      });

      expect(html).toContain("PILLAR");
      expect(html).toContain("TEAM INVITATION");
      expect(html).toContain("Hello Alice Smith,");
      expect(html).toContain("Join Acme Construction");
      expect(html).toContain("John Contractor");
      expect(html).toContain("PROJECT_MANAGER");
      expect(html).toContain("Accept Invitation &rarr;");
      expect(html).toContain("http://localhost:3000/invite/mock-secret-token");
      expect(html).toContain("newbie@acme-builders.com");
      expect(html).toContain("7 days");
    });

    it("should render clean plain text invitation fallback", () => {
      const text = emailService.renderInvitationText({
        to: "newbie@acme-builders.com",
        recipientName: "Alice Smith",
        inviterName: "John Contractor",
        tenantName: "Acme Construction",
        role: "PROJECT_MANAGER",
        inviteUrl: "http://localhost:3000/invite/mock-secret-token",
      });

      expect(text).toContain("Hello Alice Smith,");
      expect(text).toContain("Join Acme Construction on Pillar");
      expect(text).toContain("John Contractor");
      expect(text).toContain("PROJECT_MANAGER");
      expect(text).toContain("http://localhost:3000/invite/mock-secret-token");
      expect(text).toContain("expires in 7 days");
    });
  });

  describe("Email Dispatch & In-Memory Capture", () => {
    it("should send notification email and record in sent queue", async () => {
      const result = await emailService.sendNotificationEmail({
        to: "pm@pillar.build",
        recipientName: "Peter Manager",
        title: "Budget Threshold Warning",
        message: "Structural Steel item has reached 92% of budget.",
        link: "/budget",
        priority: "urgent",
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();
      expect(result.mock).toBe(true);

      const sent = emailService.getSentEmails();
      expect(sent.length).toBe(1);
      const first = sent[0]!;
      expect(first.to).toBe("pm@pillar.build");
      expect(first.subject).toBe("[Pillar] Budget Threshold Warning");
      expect(first.html).toContain("Budget Threshold Warning");
      expect(first.text).toContain("Budget Threshold Warning");
    });

    it("should support direct sendMail with multiple recipients", async () => {
      const result = await emailService.sendMail({
        to: ["user1@pillar.build", "user2@pillar.build"],
        subject: "Weekly Digest",
        text: "Summary of platform events.",
      });

      expect(result.success).toBe(true);
      const sent = emailService.getSentEmails();
      expect(sent.length).toBe(1);
      expect(sent[0]!.to).toEqual(["user1@pillar.build", "user2@pillar.build"]);
    });

    it("should clear recorded emails when requested", async () => {
      await emailService.sendMail({
        to: "test@example.com",
        subject: "Test",
      });
      expect(emailService.getSentEmails().length).toBe(1);

      emailService.clearSentEmails();
      expect(emailService.getSentEmails().length).toBe(0);
    });

    it("should send password reset email via sendPasswordResetEmail", async () => {
      const result = await emailService.sendPasswordResetEmail({
        to: "executive@pillar.build",
        recipientName: "Elena Executive",
        resetToken: "tok-reset-789",
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();

      const sent = emailService.getSentEmails();
      expect(sent.length).toBe(1);
      expect(sent[0]!.to).toBe("executive@pillar.build");
      expect(sent[0]!.subject).toBe("[Pillar] Reset Your Password");
      expect(sent[0]!.html).toContain("tok-reset-789");
      expect(sent[0]!.text).toContain("tok-reset-789");
    });

    it("should send workspace invitation email via sendInvitationEmail", async () => {
      const result = await emailService.sendInvitationEmail({
        to: "collaborator@partner.com",
        recipientName: "Collab User",
        inviterName: "Chief Engineer",
        tenantName: "Pillar Heights Corp",
        role: "SUBCONTRACTOR",
        inviteUrl: "http://localhost:3000/invite/collab-invite-token",
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();

      const sent = emailService.getSentEmails();
      expect(sent.length).toBe(1);
      const first = sent[0]!;
      expect(first.to).toBe("collaborator@partner.com");
      expect(first.subject).toBe(
        "[Pillar] You've been invited to join Pillar Heights Corp",
      );
      expect(first.html).toContain("Chief Engineer");
      expect(first.html).toContain("Pillar Heights Corp");
      expect(first.text).toContain("SUBCONTRACTOR");
    });

    it("should NOT retain sent emails in memory when NODE_ENV is production or development after 10,000+ dispatches (prevents heap leak)", async () => {
      const originalNodeEnv = process.env.NODE_ENV;
      try {
        for (const envName of ["production", "development"]) {
          process.env.NODE_ENV = envName;
          emailService.clearSentEmails();
          for (let i = 0; i < 10_005; i++) {
            // eslint-disable-next-line no-await-in-loop
            await emailService.sendMail({
              to: `user-${i}@pillar.build`,
              subject: `Dispatch ${i}`,
              text: "Memory stability check",
            });
          }
          expect(emailService.getSentEmails().length).toBe(0);
        }
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
      }
    });
  });

  describe("Nodemailer SMTP, STARTTLS, Multi-Recipient, Resend & Suppression (REL-04)", () => {
    function generateSelfSignedCert(): {
      key: string;
      cert: string;
      cleanup: () => void;
    } {
      const tmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "pillar-smtp-cert-"),
      );
      const keyPath = path.join(tmpDir, "key.pem");
      const certPath = path.join(tmpDir, "cert.pem");
      const opensslBin = fs.existsSync(
        "C:\\Program Files\\Git\\usr\\bin\\openssl.exe",
      )
        ? "C:\\Program Files\\Git\\usr\\bin\\openssl.exe"
        : "openssl";

      execFileSync(opensslBin, [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-keyout",
        keyPath,
        "-out",
        certPath,
        "-days",
        "1",
        "-nodes",
        "-subj",
        "/CN=127.0.0.1",
      ]);

      return {
        key: fs.readFileSync(keyPath, "utf8"),
        cert: fs.readFileSync(certPath, "utf8"),
        cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
      };
    }

    it("delivers to ALL to, cc, and bcc recipients over SMTP with STARTTLS handshake on port 587-style relay", async () => {
      const { key, cert, cleanup } = generateSelfSignedCert();
      const recordedRcptTo: string[] = [];
      let sawStartTls = false;
      let sawAuth = false;
      let receivedData = "";

      const server = net.createServer((rawSocket) => {
        let activeSocket: net.Socket | tls.TLSSocket = rawSocket;
        let inData = false;
        let authStage = 0;

        const attachHandlers = (sock: net.Socket | tls.TLSSocket) => {
          let buffer = "";
          sock.on("data", (chunk) => {
            buffer += chunk.toString("utf8");
            while (buffer.includes("\r\n")) {
              const idx = buffer.indexOf("\r\n");
              const line = buffer.slice(0, idx);
              buffer = buffer.slice(idx + 2);

              if (inData) {
                if (line === ".") {
                  inData = false;
                  sock.write("250 2.0.0 OK queued\r\n");
                } else {
                  receivedData += `${line}\r\n`;
                }
                continue;
              }

              if (authStage === 1) {
                // AUTH LOGIN username
                authStage = 2;
                sock.write("334 UGFzc3dvcmQ6\r\n");
                continue;
              }
              if (authStage === 2) {
                authStage = 0;
                sawAuth = true;
                sock.write("235 2.7.0 Authentication successful\r\n");
                continue;
              }

              const upper = line.toUpperCase();
              if (upper.startsWith("EHLO")) {
                sock.write(
                  sawStartTls
                    ? "250-localhost\r\n250 AUTH LOGIN PLAIN\r\n"
                    : "250-localhost\r\n250 STARTTLS\r\n",
                );
              } else if (upper === "STARTTLS") {
                sawStartTls = true;
                sock.write("220 2.0.0 Ready to start TLS\r\n");
                sock.removeAllListeners("data");
                const tlsSocket = new tls.TLSSocket(rawSocket, {
                  isServer: true,
                  key,
                  cert,
                });
                activeSocket = tlsSocket;
                attachHandlers(tlsSocket);
              } else if (upper.startsWith("AUTH PLAIN")) {
                sawAuth = true;
                sock.write("235 2.7.0 Authentication successful\r\n");
              } else if (upper.startsWith("AUTH LOGIN")) {
                authStage = 1;
                sock.write("334 VXNlcm5hbWU6\r\n");
              } else if (upper.startsWith("MAIL FROM:")) {
                sock.write("250 2.1.0 OK\r\n");
              } else if (upper.startsWith("RCPT TO:")) {
                const match = line.match(/<([^>]+)>/);
                if (match?.[1]) {
                  recordedRcptTo.push(match[1].toLowerCase());
                }
                sock.write("250 2.1.5 OK\r\n");
              } else if (upper === "DATA") {
                inData = true;
                sock.write("354 End data with <CR><LF>.<CR><LF>\r\n");
              } else if (upper === "QUIT") {
                sock.write("221 2.0.0 Bye\r\n");
                sock.end();
              } else {
                sock.write("250 OK\r\n");
              }
            }
          });
        };

        attachHandlers(activeSocket);
        activeSocket.write("220 localhost ESMTP Mock\r\n");
      });

      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const port = (server.address() as net.AddressInfo).port;

      try {
        emailService.setTransportOverrideForTesting({
          provider: "smtp",
          host: "127.0.0.1",
          port,
          secure: false,
          requireTls: true,
          pool: false,
          user: "smtp-user",
          pass: "smtp-pass",
          rejectUnauthorized: false,
        });

        const result = await emailService.sendMail({
          to: ["primary@pillar.build", "secondary@pillar.build"],
          cc: ["cc-lead@pillar.build"],
          bcc: ["audit-bcc@pillar.build"],
          subject: "Multi-Recipient STARTTLS Test",
          text: "Hello all recipients",
          html: "<p>Hello all recipients</p>",
        });

        expect(result.success).toBe(true);
        expect(result.mock).toBe(false);
        expect(sawStartTls).toBe(true);
        expect(sawAuth).toBe(true);
        expect(recordedRcptTo).toEqual([
          "primary@pillar.build",
          "secondary@pillar.build",
          "cc-lead@pillar.build",
          "audit-bcc@pillar.build",
        ]);
        expect(receivedData).toContain(
          "Subject: Multi-Recipient STARTTLS Test",
        );
      } finally {
        emailService.setTransportOverrideForTesting(null);
        await new Promise<void>((resolve) => server.close(() => resolve()));
        cleanup();
      }
    });

    it("dispatches multi-recipient emails via Resend HTTP API and reports errors on non-2xx responses", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ id: "resend_msg_123" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response("Rate limit exceeded", { status: 429 }),
        );

      try {
        emailService.setTransportOverrideForTesting({
          provider: "resend",
          resendApiKey: "re_test_12345",
        });

        const okResult = await emailService.sendMail({
          to: ["a@pillar.build", "b@pillar.build"],
          cc: "c@pillar.build",
          bcc: "d@pillar.build",
          replyTo: "support@pillar.build",
          subject: "Resend API Test",
          html: "<p>Test</p>",
        });

        expect(okResult.success).toBe(true);
        expect(okResult.messageId).toBe("resend_msg_123");
        expect(fetchSpy).toHaveBeenCalledWith(
          "https://api.resend.com/emails",
          expect.objectContaining({
            method: "POST",
            headers: expect.objectContaining({
              Authorization: "Bearer re_test_12345",
            }),
          }),
        );

        const failResult = await emailService.sendMail({
          to: "a@pillar.build",
          subject: "Resend Failure Test",
          text: "Should return failure",
        });
        expect(failResult.success).toBe(false);
        expect(failResult.error).toContain("Resend API error (429)");
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it("skips hard-bounced / suppressed recipients stored in Redis", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(JSON.stringify({ id: "resend_filtered" }), {
          status: 200,
        }),
      );

      mockRedis.mget.mockImplementation(async (...keys: string[]) =>
        keys.map((k) =>
          k === getEmailSuppressionKey("bounced@pillar.build")
            ? JSON.stringify({ eventType: "hard_bounce" })
            : null,
        ),
      );

      try {
        emailService.setTransportOverrideForTesting({
          provider: "resend",
          resendApiKey: "re_test_12345",
        });

        const partial = await emailService.sendMail({
          to: ["bounced@pillar.build", "valid@pillar.build"],
          subject: "Suppression Filter Test",
          text: "Hello",
        });

        expect(partial.success).toBe(true);
        expect(partial.suppressedRecipients).toEqual(["bounced@pillar.build"]);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        const callInit = fetchSpy.mock.calls[0]?.[1] as RequestInit | undefined;
        const bodyArg = JSON.parse(String(callInit?.body));
        expect(bodyArg.to).toEqual(["valid@pillar.build"]);

        const allSuppressed = await emailService.sendMail({
          to: "bounced@pillar.build",
          subject: "All Suppressed",
          text: "Should not call provider",
        });
        expect(allSuppressed.success).toBe(true);
        expect(allSuppressed.suppressedRecipients).toEqual([
          "bounced@pillar.build",
        ]);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it("parses SMTP_SECURE='false' as false (not coerced boolean true) in @pillar/config", () => {
      const parsed = envSchema.parse({
        NODE_ENV: "production",
        JWT_SECRET: "super-secure-production-jwt-secret-key-12345",
        COOKIE_SECRET: "distinct-cookie-secret-for-production-min-32-chars",
        ENCRYPTION_KEY:
          "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34",
        DATABASE_URL: "postgresql://user:pass@postgres:5432/pillar",
        REDIS_URL: "redis://redis:6379",
        S3_BUCKET: "pillar-prod-storage",
        SMTP_SECURE: "false",
        SMTP_REQUIRE_TLS: "true",
      });

      expect(parsed.SMTP_SECURE).toBe(false);
      expect(parsed.SMTP_REQUIRE_TLS).toBe(true);
    });
  });

  describe("processNotificationsWork Email Queue Integration", () => {
    it("should enqueue send-email job when user has emailEnabled: true", async () => {
      const mockPrisma = {
        notificationPreference: {
          findMany: vi.fn().mockResolvedValue([
            {
              userId: "user-email-on",
              inAppEnabled: true,
              emailEnabled: true,
              notifyTaskAssigned: true,
            },
          ]),
        },
        user: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: "user-email-on",
              email: "active-worker@example.com",
              name: "Active Worker",
            },
          ]),
        },
        notification: {
          create: vi.fn().mockImplementation((args) =>
            Promise.resolve({
              id: "notif-uuid-1",
              ...args.data,
            }),
          ),
        },
      } as unknown as PrismaClient;

      const result = await processNotificationsWork(mockPrisma, {
        tenantId: "tenant-1",
        userIds: ["user-email-on"],
        type: "TASK_ASSIGNED",
        title: "New Task Assigned",
        message: "You have been assigned to Finish Carpentry.",
        preferenceKey: "notifyTaskAssigned",
      });

      expect(result.sent).toBe(1);
      expect(result.emailsQueued).toBe(1);

      expect(notificationsQueue.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: "send-email",
          data: expect.objectContaining({
            to: "active-worker@example.com",
            recipientName: "Active Worker",
            title: "New Task Assigned",
            message: "You have been assigned to Finish Carpentry.",
          }),
        }),
      ]);
    });

    it("should NOT enqueue send-email job when user has emailEnabled: false", async () => {
      const mockPrisma = {
        notificationPreference: {
          findMany: vi.fn().mockResolvedValue([
            {
              userId: "user-email-off",
              inAppEnabled: true,
              emailEnabled: false,
              notifyTaskAssigned: true,
            },
          ]),
        },
        user: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: "user-email-off",
              email: "optout@example.com",
              name: "Optout User",
            },
          ]),
        },
        notification: {
          create: vi.fn().mockImplementation((args) =>
            Promise.resolve({
              id: "notif-uuid-2",
              ...args.data,
            }),
          ),
        },
      } as unknown as PrismaClient;

      const result = await processNotificationsWork(mockPrisma, {
        tenantId: "tenant-1",
        userIds: ["user-email-off"],
        type: "TASK_ASSIGNED",
        title: "New Task Assigned",
        message: "Task details",
        preferenceKey: "notifyTaskAssigned",
      });

      expect(result.sent).toBe(1);
      expect(result.emailsQueued).toBe(0);
      expect(notificationsQueue.addBulk).not.toHaveBeenCalled();
    });

    it("should NOT enqueue send-email job when preferenceKey is disabled for user", async () => {
      const mockPrisma = {
        notificationPreference: {
          findMany: vi.fn().mockResolvedValue([
            {
              userId: "user-task-disabled",
              inAppEnabled: true,
              emailEnabled: true,
              notifyTaskAssigned: false, // disabled for tasks
            },
          ]),
        },
        user: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        notification: {
          create: vi.fn(),
        },
      } as unknown as PrismaClient;

      const result = await processNotificationsWork(mockPrisma, {
        tenantId: "tenant-1",
        userIds: ["user-task-disabled"],
        type: "TASK_ASSIGNED",
        title: "New Task Assigned",
        message: "Task details",
        preferenceKey: "notifyTaskAssigned",
      });

      expect(result.sent).toBe(0);
      expect(result.emailsQueued).toBe(0);
      expect(notificationsQueue.addBulk).not.toHaveBeenCalled();
    });
  });
});
