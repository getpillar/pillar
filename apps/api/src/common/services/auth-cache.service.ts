import type { Redis } from "ioredis";
import { serverConfig } from "@pillar/config";
import { Role, Permission, TTLCache } from "@pillar/shared";
import { redis, createRedisConnection } from "@/common/redis.js";
import { logger } from "@/common/logger.js";

export interface CachedMembership {
  role: Role;
  permissions: Permission[];
}

export const MEMBERSHIP_CACHE_TTL_SECONDS = 15;
export const USER_PROFILE_CACHE_TTL_SECONDS = 60;
export const MEMBERSHIP_INVALIDATE_CHANNEL = "auth:membership:invalidate";

/**
 * Local TTL caches retained exclusively for unit test execution and
 * graceful degradation if Redis is temporarily unreachable.
 * In normal production operation, Redis serves as the single shared cache.
 */
export const membershipCache = new TTLCache<CachedMembership>(
  MEMBERSHIP_CACHE_TTL_SECONDS * 1000,
);
export const localUserProfileCache = new TTLCache<unknown>(
  USER_PROFILE_CACHE_TTL_SECONDS * 1000,
);

export const getApiMembershipKey = (userId: string, tenantId: string): string =>
  `auth:membership:${userId}:${tenantId}`;

export const getAiMembershipKey = (userId: string, tenantId: string): string =>
  `ai:membership:${userId}:${tenantId}`;

export const getUserProfileKey = (userId: string): string =>
  `auth:user-profile:${userId}`;

function isRedisReady(): boolean {
  return Boolean(
    redis && (redis.status === "ready" || redis.status === "connect"),
  );
}

async function scanAndDeletePrefix(pattern: string): Promise<void> {
  if (!isRedisReady()) return;

  if (typeof redis.scan === "function") {
    let cursor = "0";
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== "0");
  }
}

export async function getCachedMembership(
  userId: string,
  tenantId: string,
): Promise<CachedMembership | undefined> {
  const localKey = `${userId}:${tenantId}`;

  if (isRedisReady()) {
    try {
      const raw = await redis.get(getApiMembershipKey(userId, tenantId));
      if (raw) {
        return JSON.parse(raw) as CachedMembership;
      }
      return undefined;
    } catch (err) {
      logger.warn(
        { err, userId, tenantId },
        "[AuthCache] Redis GET failed for membership cache; falling back to local cache",
      );
    }
  }

  return membershipCache.get(localKey);
}

export async function setCachedMembership(
  userId: string,
  tenantId: string,
  data: CachedMembership,
): Promise<void> {
  const localKey = `${userId}:${tenantId}`;

  if (isRedisReady()) {
    try {
      await redis.set(
        getApiMembershipKey(userId, tenantId),
        JSON.stringify(data),
        "EX",
        MEMBERSHIP_CACHE_TTL_SECONDS,
      );
      return;
    } catch (err) {
      logger.warn(
        { err, userId, tenantId },
        "[AuthCache] Redis SET failed for membership cache; storing in local fallback cache",
      );
    }
  }

  membershipCache.set(localKey, data);
}

export async function getCachedUserProfile<T>(
  userId: string,
): Promise<T | undefined> {
  if (isRedisReady()) {
    try {
      const raw = await redis.get(getUserProfileKey(userId));
      if (raw) {
        return JSON.parse(raw) as T;
      }
      return undefined;
    } catch (err) {
      logger.warn(
        { err, userId },
        "[AuthCache] Redis GET failed for user profile cache; falling back to local cache",
      );
    }
  }

  return localUserProfileCache.get(userId) as T | undefined;
}

export async function setCachedUserProfile<T>(
  userId: string,
  profile: T,
): Promise<void> {
  if (isRedisReady()) {
    try {
      await redis.set(
        getUserProfileKey(userId),
        JSON.stringify(profile),
        "EX",
        USER_PROFILE_CACHE_TTL_SECONDS,
      );
      return;
    } catch (err) {
      logger.warn(
        { err, userId },
        "[AuthCache] Redis SET failed for user profile cache; storing in local fallback cache",
      );
    }
  }

  localUserProfileCache.set(userId, profile);
}

export function evictLocalAuthCaches(userId: string, tenantId: string): void {
  if (tenantId === "*") {
    membershipCache.clear();
  } else {
    membershipCache.delete(`${userId}:${tenantId}`);
  }
  localUserProfileCache.delete(userId);
}

export async function invalidateUserProfileCache(
  userId: string,
): Promise<void> {
  localUserProfileCache.delete(userId);

  if (isRedisReady()) {
    try {
      await Promise.allSettled([
        redis.del(getUserProfileKey(userId)),
        redis.publish(
          MEMBERSHIP_INVALIDATE_CHANNEL,
          JSON.stringify({ userId, tenantId: "", profileOnly: true }),
        ),
      ]);
    } catch (err) {
      logger.warn(
        { err, userId },
        "[AuthCache] Failed to invalidate user profile cache in Redis",
      );
    }
  }
}

/**
 * Invalidates cached membership and user profile across local fallback memory,
 * shared Redis keys (both API and PillarAI), and Redis Pub/Sub subscribers.
 */
export async function invalidateMembershipCache(
  userId: string,
  tenantId: string,
): Promise<void> {
  evictLocalAuthCaches(userId, tenantId);

  if (isRedisReady()) {
    try {
      const ops: Promise<unknown>[] = [
        redis.del(getUserProfileKey(userId)),
        redis.publish(
          MEMBERSHIP_INVALIDATE_CHANNEL,
          JSON.stringify({ userId, tenantId }),
        ),
      ];

      if (tenantId === "*") {
        ops.push(scanAndDeletePrefix(`auth:membership:${userId}:*`));
        ops.push(scanAndDeletePrefix(`ai:membership:${userId}:*`));
      } else {
        ops.push(
          redis.del(
            getApiMembershipKey(userId, tenantId),
            getAiMembershipKey(userId, tenantId),
          ),
        );
      }

      await Promise.allSettled(ops);
    } catch (err) {
      logger.warn(
        { err, userId, tenantId },
        "[AuthCache] Failed to publish membership cache invalidation to Redis",
      );
    }
  }
}

export interface AuthInvalidationSubscriberOptions {
  client?: Redis;
  force?: boolean;
}

class AuthInvalidationSubscriber {
  private subscriber: Redis | null = null;
  private ownsClient = false;
  private activeSubscribers = 0;

  private handleMessage = (channel: string, message: string): void => {
    if (channel !== MEMBERSHIP_INVALIDATE_CHANNEL) return;
    try {
      const parsed = JSON.parse(message) as {
        userId?: string;
        tenantId?: string;
        profileOnly?: boolean;
      };
      if (!parsed.userId) return;

      if (parsed.profileOnly) {
        localUserProfileCache.delete(parsed.userId);
        return;
      }

      evictLocalAuthCaches(parsed.userId, parsed.tenantId ?? "*");
    } catch (err) {
      logger.warn(
        { err, message },
        "[AuthCache] Failed to parse membership invalidation Pub/Sub payload",
      );
    }
  };

  public async start(
    options?: AuthInvalidationSubscriberOptions,
  ): Promise<void> {
    this.activeSubscribers++;
    if (this.subscriber) {
      return;
    }

    const isTest = serverConfig.isTest || process.env.VITEST === "true";
    if (isTest && !options?.force && !options?.client) {
      return;
    }

    this.ownsClient = !options?.client;
    const client = options?.client ?? createRedisConnection();
    this.subscriber = client;

    client.on("message", this.handleMessage);
    client.on("ready", () => {
      void client.subscribe(MEMBERSHIP_INVALIDATE_CHANNEL).catch((err) => {
        logger.warn(
          { err },
          "[AuthCache] Failed to resubscribe to membership invalidation channel on ready",
        );
      });
    });

    try {
      await client.subscribe(MEMBERSHIP_INVALIDATE_CHANNEL);
    } catch (err) {
      logger.warn(
        { err },
        "[AuthCache] Failed to subscribe to membership invalidation channel",
      );
    }
  }

  public async stop(): Promise<void> {
    this.activeSubscribers = Math.max(0, this.activeSubscribers - 1);
    if (this.activeSubscribers > 0 || !this.subscriber) {
      return;
    }

    const client = this.subscriber;
    this.subscriber = null;

    client.off?.("message", this.handleMessage);
    try {
      await client.unsubscribe(MEMBERSHIP_INVALIDATE_CHANNEL);
    } catch {
      // ignore
    }

    if (this.ownsClient && typeof client.quit === "function") {
      try {
        await client.quit();
      } catch {
        // ignore
      }
    }
    this.ownsClient = false;
  }

  public async resetForTesting(): Promise<void> {
    this.activeSubscribers = 0;
    const client = this.subscriber;
    this.subscriber = null;
    if (client) {
      client.off?.("message", this.handleMessage);
      try {
        await client.unsubscribe(MEMBERSHIP_INVALIDATE_CHANNEL);
      } catch {
        // ignore
      }
      if (this.ownsClient && typeof client.quit === "function") {
        try {
          await client.quit();
        } catch {
          // ignore
        }
      }
    }
    this.ownsClient = false;
  }
}

export const authInvalidationSubscriber = new AuthInvalidationSubscriber();
