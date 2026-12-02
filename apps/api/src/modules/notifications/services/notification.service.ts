import {
  prisma,
  type Prisma,
  type Notification,
  type NotificationPreference,
} from "@pillar/database";
import { ensureNotificationPreference } from "@/common/integrations/notifications.js";
import { randomBytes, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { redis, createRedisConnection } from "@/common/redis.js";
import { logger } from "@/common/logger.js";
import type {
  ReplaceNotificationPreference,
  PatchNotificationPreference,
} from "../schemas/notification.schema.js";

export const getNotifications = async (
  tenantId: string,
  userId: string,
  query: { status?: string; priority?: string; page: number; limit: number },
) => {
  const { status, priority, page, limit } = query;

  const where: Prisma.NotificationWhereInput = {
    tenantId,
    userId,
    deletedAt: null,
  };
  if (status === "unread") where.isRead = false;
  if (status === "read") where.isRead = true;
  if (priority) where.priority = priority;

  const [items, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
  ]);

  return {
    data: {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const getUnreadCount = async (tenantId: string, userId: string) => {
  const where: Prisma.NotificationWhereInput = {
    tenantId,
    userId,
    isRead: false,
    deletedAt: null,
  };

  const count = await prisma.notification.count({
    where,
  });

  return { data: { count } };
};

export const markAsRead = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const where: Prisma.NotificationWhereInput = {
    id,
    tenantId,
    userId,
    isRead: false,
    deletedAt: null,
  };

  const result = await prisma.notification.updateMany({
    where,
    data: { isRead: true, readAt: new Date() },
  });

  if (result.count === 0) {
    const existing = await prisma.notification.findFirst({
      where: { id, tenantId, userId, deletedAt: null },
      select: { id: true, isRead: true },
    });

    if (existing && existing.isRead) {
      return { data: true };
    }

    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const markAllAsRead = async (tenantId: string, userId: string) => {
  const where: Prisma.NotificationWhereInput = {
    tenantId,
    userId,
    isRead: false,
    deletedAt: null,
  };

  await prisma.notification.updateMany({
    where,
    data: { isRead: true, readAt: new Date() },
  });

  return { data: true };
};

export const getPreferences = async (
  tenantId: string,
  userId: string,
): Promise<{ data: NotificationPreference }> => {
  const preference = await ensureNotificationPreference(
    prisma,
    tenantId,
    userId,
  );
  return { data: preference };
};

export const updatePreferences = async (
  tenantId: string,
  userId: string,
  updates: PatchNotificationPreference,
): Promise<{ data: NotificationPreference }> => {
  const preference = await prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    create: { tenantId, userId, ...updates },
    update: updates,
  });

  return { data: preference };
};

export const replacePreferences = async (
  tenantId: string,
  userId: string,
  preferences: ReplaceNotificationPreference,
): Promise<{ data: NotificationPreference }> => {
  const preference = await prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    create: { tenantId, userId, ...preferences },
    update: preferences,
  });

  return { data: preference };
};

export const resetPreferences = async (
  tenantId: string,
  userId: string,
): Promise<{ data: NotificationPreference }> => {
  const defaults = {
    inAppEnabled: true,
    emailEnabled: false,
    digestFrequency: "immediate",
    notifyTaskAssigned: true,
    notifyRfiAssigned: true,
    notifyRfiResponse: true,
    notifyProjectUpdates: true,
    notifyBudgetAlerts: true,
    notifyDocumentApproval: true,
    notifyChangeOrder: true,
    notifySafetyIncident: true,
    notifyEquipmentStatus: true,
    notifySubmittalWorkflow: true,
  };

  const preference = await prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    create: { tenantId, userId, ...defaults },
    update: defaults,
  });

  return { data: preference };
};

export const verifyUserMembership = async (
  tenantId: string,
  userId: string,
): Promise<boolean> => {
  const membership = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId },
    select: { id: true },
  });

  return Boolean(membership);
};

export interface MissedNotificationsResult {
  notifications: Notification[];
  hasMore: boolean;
}

export const getMissedNotifications = async (
  tenantId: string,
  userId: string,
  lastEventId?: string,
  limit = 50,
): Promise<MissedNotificationsResult> => {
  if (!lastEventId) {
    return { notifications: [], hasMore: false };
  }

  const lastNotification = await prisma.notification.findFirst({
    where: { id: lastEventId, tenantId, userId, deletedAt: null },
    select: { createdAt: true },
  });

  if (!lastNotification) {
    return { notifications: [], hasMore: false };
  }

  const safeLimit = Math.min(100, Math.max(1, limit ?? 50));

  const missedWhere: Prisma.NotificationWhereInput = {
    tenantId,
    userId,
    createdAt: { gt: lastNotification.createdAt },
    deletedAt: null,
  };

  const items = await prisma.notification.findMany({
    where: missedWhere,
    orderBy: { createdAt: "asc" },
    take: safeLimit + 1,
  });

  const hasMore = items.length > safeLimit;
  const notifications = hasMore ? items.slice(0, safeLimit) : items;

  return {
    notifications,
    hasMore,
  };
};

export const generateStreamTicket = async (authHeader: string) => {
  const ticket = randomBytes(32).toString("hex");
  await redis.set(`ticket:${ticket}`, authHeader, "EX", 30);
  return { ticket };
};

export const consumeStreamTicket = async (ticket: string) => {
  const authHeader = await redis.get(`ticket:${ticket}`);
  if (authHeader) {
    await redis.del(`ticket:${ticket}`);
  }
  return authHeader;
};

export type NotificationMessageListener = (message: string) => void;

/**
 * Shared Redis subscriber that multiplexes user notification channels
 * across a single Redis connection rather than creating one connection per client.
 */
export class NotificationSubscriberHub {
  private subscriber: Redis | null = null;
  private channelListeners = new Map<
    string,
    Set<NotificationMessageListener>
  >();
  private eventHandlersRegistered = false;

  public getSubscriber(): Redis {
    if (!this.subscriber) {
      this.subscriber = createRedisConnection();
      this.attachEvents();
    }
    return this.subscriber;
  }

  private attachEvents(): void {
    if (!this.subscriber || this.eventHandlersRegistered) return;
    this.eventHandlersRegistered = true;

    this.subscriber.on("message", (channel: string, message: string) => {
      const listeners = this.channelListeners.get(channel);
      if (listeners && listeners.size > 0) {
        for (const listener of listeners) {
          try {
            listener(message);
          } catch (err) {
            logger.error(
              { err, channel },
              "Error in notification subscriber listener callback",
            );
          }
        }
      }
    });

    this.subscriber.on("error", (err: unknown) => {
      logger.error({ err }, "Redis error on notification subscriber client");
    });

    this.subscriber.on("ready", async () => {
      if (this.channelListeners.size > 0 && this.subscriber) {
        const channels = Array.from(this.channelListeners.keys());
        try {
          await this.subscriber.subscribe(...channels);
          logger.info(
            { channels: channels.length },
            "Resubscribed to notification channels on ready",
          );
        } catch (err) {
          logger.error({ err }, "Failed to resubscribe channels on ready");
        }
      }
    });
  }

  public async subscribeChannel(
    channel: string,
    listener: NotificationMessageListener,
  ): Promise<() => Promise<void>> {
    const sub = this.getSubscriber();

    let listeners = this.channelListeners.get(channel);
    const isFirstListener = !listeners || listeners.size === 0;

    if (!listeners) {
      listeners = new Set<NotificationMessageListener>();
      this.channelListeners.set(channel, listeners);
    }
    listeners.add(listener);

    if (isFirstListener) {
      await sub.subscribe(channel);
    }

    return async () => {
      await this.unsubscribeChannel(channel, listener);
    };
  }

  public async unsubscribeChannel(
    channel: string,
    listener: NotificationMessageListener,
  ): Promise<void> {
    const listeners = this.channelListeners.get(channel);
    if (!listeners) return;

    listeners.delete(listener);
    if (listeners.size === 0) {
      this.channelListeners.delete(channel);
      if (this.subscriber) {
        try {
          await this.subscriber.unsubscribe(channel);
        } catch (err) {
          logger.error(
            { err, channel },
            "Failed to unsubscribe from Redis channel",
          );
        }
      }
    }
  }

  public async subscribeUser(
    userId: string,
    listener: NotificationMessageListener,
  ): Promise<() => Promise<void>> {
    return this.subscribeChannel(`user:notifications:${userId}`, listener);
  }

  public async unsubscribeUser(
    userId: string,
    listener: NotificationMessageListener,
  ): Promise<void> {
    return this.unsubscribeChannel(`user:notifications:${userId}`, listener);
  }

  public async subscribeTenant(
    tenantId: string,
    listener: NotificationMessageListener,
  ): Promise<() => Promise<void>> {
    const unsubTenant = await this.subscribeChannel(
      `tenant:notifications:${tenantId}`,
      listener,
    );
    const unsubLegacy = await this.subscribeChannel(
      `user:notifications:${tenantId}`,
      listener,
    );
    return async () => {
      await Promise.allSettled([unsubTenant(), unsubLegacy()]);
    };
  }

  public async unsubscribeTenant(
    tenantId: string,
    listener: NotificationMessageListener,
  ): Promise<void> {
    await this.unsubscribeChannel(`tenant:notifications:${tenantId}`, listener);
    await this.unsubscribeChannel(`user:notifications:${tenantId}`, listener);
  }

  public getActiveChannelCount(): number {
    return this.channelListeners.size;
  }

  public getActiveListenerCount(userId?: string): number {
    if (userId) {
      const channel = `user:notifications:${userId}`;
      return this.channelListeners.get(channel)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.channelListeners.values()) {
      total += set.size;
    }
    return total;
  }

  public async close(): Promise<void> {
    if (this.subscriber) {
      try {
        await this.subscriber.quit();
      } catch {
        // ignore
      }
      this.subscriber = null;
      this.eventHandlersRegistered = false;
      this.channelListeners.clear();
    }
  }

  public resetForTesting(): void {
    this.subscriber = null;
    this.eventHandlersRegistered = false;
    this.channelListeners.clear();
  }
}

export const notificationSubscriberHub = new NotificationSubscriberHub();

export const subscribeUserNotifications = async (
  userId: string,
  listener: NotificationMessageListener,
) => {
  return notificationSubscriberHub.subscribeUser(userId, listener);
};

export const subscribeTenantNotifications = async (
  tenantId: string,
  listener: NotificationMessageListener,
) => {
  return notificationSubscriberHub.subscribeTenant(tenantId, listener);
};

export interface SSEConnectionAdmission {
  allowed: boolean;
  reason?: "USER_LIMIT_EXCEEDED" | "GLOBAL_LIMIT_EXCEEDED";
}

export interface DistributedSSEConnectionResult extends SSEConnectionAdmission {
  release?: () => Promise<void>;
}

const DEFAULT_SSE_LEASE_TTL_MS = 31 * 60 * 1000;

/**
 * Tracks and limits concurrent SSE connections per user (distributed across pods via Redis ZSET
 * with automatic TTL lease expiry) and globally per process instance (to protect local FD/socket capacity).
 */
export class SSEConnectionManager {
  private userConnectionCounts = new Map<string, number>();
  private totalConnections = 0;
  public readonly maxConnectionsPerUser: number;
  public readonly maxGlobalConnections: number;

  constructor(maxPerUser = 10, maxGlobal = 5000) {
    this.maxConnectionsPerUser = maxPerUser;
    this.maxGlobalConnections = maxGlobal;
  }

  public canConnect(userId: string): SSEConnectionAdmission {
    if (this.totalConnections >= this.maxGlobalConnections) {
      return { allowed: false, reason: "GLOBAL_LIMIT_EXCEEDED" };
    }
    const current = this.userConnectionCounts.get(userId) || 0;
    if (current >= this.maxConnectionsPerUser) {
      return { allowed: false, reason: "USER_LIMIT_EXCEEDED" };
    }
    return { allowed: true };
  }

  public trackConnection(userId: string): () => void {
    const current = this.userConnectionCounts.get(userId) || 0;
    this.userConnectionCounts.set(userId, current + 1);
    this.totalConnections++;

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const count = this.userConnectionCounts.get(userId) || 1;
      if (count <= 1) {
        this.userConnectionCounts.delete(userId);
      } else {
        this.userConnectionCounts.set(userId, count - 1);
      }
      this.totalConnections = Math.max(0, this.totalConnections - 1);
    };
  }

  /**
   * Acquires both local process-capacity admission and cluster-wide per-user SSE slot in Redis.
   * Falls back to local admission tracking when Redis is unavailable or in unit tests.
   */
  public async acquireDistributedConnection(
    userId: string,
    ttlMs = DEFAULT_SSE_LEASE_TTL_MS,
  ): Promise<DistributedSSEConnectionResult> {
    const localAdmission = this.canConnect(userId);
    if (!localAdmission.allowed) {
      return localAdmission;
    }

    const isRedisReady =
      redis &&
      (redis.status === "ready" || redis.status === "connect") &&
      typeof redis.zremrangebyscore === "function";

    if (isRedisReady) {
      const key = `sse:user:connections:${userId}`;
      const connectionId = randomUUID();
      const now = Date.now();

      try {
        await redis.zremrangebyscore(key, "-inf", now);
        const clusterCount = await redis.zcard(key);
        if (clusterCount >= this.maxConnectionsPerUser) {
          return { allowed: false, reason: "USER_LIMIT_EXCEEDED" };
        }

        await redis.zadd(key, now + ttlMs, connectionId);
        await redis.pexpire(key, ttlMs);

        const releaseLocal = this.trackConnection(userId);
        let released = false;
        return {
          allowed: true,
          release: async () => {
            if (released) return;
            released = true;
            releaseLocal();
            if (redis.status === "ready" || redis.status === "connect") {
              await redis.zrem(key, connectionId).catch(() => {});
            }
          },
        };
      } catch (err) {
        logger.warn(
          { err, userId },
          "[SSEConnectionManager] Redis distributed tracking failed; falling back to local tracking",
        );
      }
    }

    const releaseLocal = this.trackConnection(userId);
    return {
      allowed: true,
      release: async () => {
        releaseLocal();
      },
    };
  }

  public getUserConnectionCount(userId: string): number {
    return this.userConnectionCounts.get(userId) || 0;
  }

  public getTotalConnections(): number {
    return this.totalConnections;
  }

  public reset(): void {
    this.userConnectionCounts.clear();
    this.totalConnections = 0;
  }
}

export const sseConnectionManager = new SSEConnectionManager();

export const createNotificationSubscriber = () => {
  return createRedisConnection();
};
