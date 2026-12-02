import { describe, it, expect, beforeEach, vi } from "vitest";
import type { PrismaClient } from "@pillar/database";
import { emailService } from "@/common/services/email.service.js";
import { processNotificationsWork } from "@/common/integrations/notifications.js";
import { notificationsQueue } from "@/common/queues.js";

vi.mock("@/common/queues.js", () => ({
  notificationsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-1" }),
    addBulk: vi.fn().mockResolvedValue([{ id: "job-1" }]),
  },
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    publish: vi.fn().mockResolvedValue(1),
  },
}));

describe("EmailService & Email Notification Delivery Suite", () => {
  beforeEach(() => {
    emailService.clearSentEmails();
    vi.clearAllMocks();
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

    it("should NOT retain sent emails in memory when NODE_ENV is production (prevents heap leak)", async () => {
      const originalNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        await emailService.sendMail({
          to: "prod-user@pillar.build",
          subject: "Prod Email",
          text: "Should not be retained in process memory",
        });

        expect(emailService.getSentEmails().length).toBe(0);
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
      }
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
