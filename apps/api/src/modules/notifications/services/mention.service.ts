import { prisma } from "@pillar/database";

interface MentionContext {
  tenantId: string;
  actorId: string;
  projectId: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  priority?: "low" | "normal" | "high" | "urgent";
}

/**
 * Extracts mentioned user IDs from a string.
 * Looks for the pattern @[User Name](userId)
 */
export function extractMentions(text: string): string[] {
  if (!text) return [];
  const regex = /@\[.*?\]\((.*?)\)/g;
  const matches = [...text.matchAll(regex)];
  // Use Set to remove duplicates in case the same user is mentioned multiple times
  const userIds = [...new Set(matches.map((m) => m[1]))].filter(
    (id): id is string => Boolean(id),
  );
  return userIds;
}

/**
 * Parses text for mentions and sends a notification to each mentioned user.
 */
export async function notifyMentions(text: string, context: MentionContext) {
  const userIds = extractMentions(text);

  // Exclude the actor (they shouldn't notify themselves)
  const notifyIds = userIds.filter((id) => id !== context.actorId);

  if (notifyIds.length === 0) return;

  // Verify the users actually exist and belong to the tenant
  const validUsers = await prisma.user.findMany({
    where: {
      id: { in: notifyIds },
      memberships: {
        some: { tenantId: context.tenantId },
      },
    },
    select: { id: true },
  });

  const validUserIds = validUsers.map((u) => u.id);

  if (validUserIds.length === 0) return;

  // Create notifications
  await prisma.notification.createMany({
    data: validUserIds.map((userId) => ({
      tenantId: context.tenantId,
      userId,
      type: context.type,
      title: context.title,
      message: context.message,
      link: context.link,
      priority: context.priority || "normal",
    })),
  });
}
