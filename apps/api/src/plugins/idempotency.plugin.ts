import fp from "fastify-plugin";
import { redis } from "@/common/redis.js";
import { FastifyRequest, FastifyReply } from "fastify";
import { sendBadRequest, sendConflict } from "@/common/utils/response.util.js";

export const idempotencyPlugin = fp(async (fastify) => {
  fastify.decorate(
    "requireIdempotency",
    async (request: FastifyRequest, reply: FastifyReply) => {
      const idempotencyKey = request.headers["idempotency-key"] as
        | string
        | undefined;

      if (!idempotencyKey) {
        return sendBadRequest(
          reply,
          "MISSING_HEADER",
          "Idempotency-Key header is required for this operation.",
        );
      }

      const tenantId = request.tenantId;
      if (!tenantId) {
        return sendBadRequest(
          reply,
          "MISSING_TENANT",
          "Tenant context is required.",
        );
      }

      const redisKey = `idempotency:${tenantId}:${idempotencyKey}`;

      try {
        // Atomic lock acquisition: Set if Not Exists with 60s TTL for in-progress phase
        const acquired = await redis.set(
          redisKey,
          JSON.stringify({ status: "IN_PROGRESS" }),
          "EX",
          60,
          "NX",
        );

        if (!acquired) {
          // Key already exists — check whether it's in-progress or completed
          const existing = await redis.get(redisKey);

          if (existing) {
            try {
              const parsed = JSON.parse(existing);

              if (parsed.status === "IN_PROGRESS") {
                return sendConflict(
                  reply,
                  "IN_PROGRESS",
                  "A request with this Idempotency-Key is already in progress.",
                );
              }

              if (parsed.status === "DONE") {
                // Replay the cached response
                reply.status(parsed.statusCode);
                for (const [key, value] of Object.entries(
                  parsed.headers || {},
                )) {
                  if (value !== undefined) {
                    reply.header(key, value as string);
                  }
                }
                return reply.send(parsed.body);
              }
            } catch {
              // Malformed entry in Redis; proceed
            }
          }
        }
      } catch (err) {
        // Fail-open if Redis encounters connection or operational issues
        request.log.warn(
          { err },
          "[Idempotency] Redis error during key check, proceeding without idempotency lock",
        );
      }
    },
  );

  // If unhandled error occurs during request execution, remove in-progress lock so client can retry
  fastify.addHook("onError", async (request, _reply, _error) => {
    const idempotencyKey = request.headers["idempotency-key"] as
      | string
      | undefined;
    const tenantId = request.tenantId;

    if (idempotencyKey && tenantId) {
      const redisKey = `idempotency:${tenantId}:${idempotencyKey}`;
      try {
        await redis.del(redisKey);
      } catch (err) {
        request.log.warn(
          { err },
          "[Idempotency] Redis error during onError lock cleanup",
        );
      }
    }
  });

  // We use onSend hook globally, but we only intercept if the idempotency-key header is present
  fastify.addHook("onSend", async (request, reply, payload) => {
    const idempotencyKey = request.headers["idempotency-key"] as
      | string
      | undefined;
    const tenantId = request.tenantId;

    if (idempotencyKey && tenantId) {
      const redisKey = `idempotency:${tenantId}:${idempotencyKey}`;

      try {
        // If the request failed with a 5xx server error, remove the in-progress lock
        // so the client can safely retry the operation.
        if (reply.statusCode >= 500) {
          await redis.del(redisKey);
          return payload;
        }

        // Parse payload if it's string (JSON)
        let parsedBody = payload;
        if (typeof payload === "string") {
          try {
            parsedBody = JSON.parse(payload);
          } catch {
            // keep as string
          }
        }

        await redis.set(
          redisKey,
          JSON.stringify({
            status: "DONE",
            statusCode: reply.statusCode,
            headers: reply.getHeaders(),
            body: parsedBody,
          }),
          "EX",
          86400, // 24 hours
        );
      } catch (err) {
        request.log.warn(
          { err },
          "[Idempotency] Redis error during onSend caching",
        );
      }
    }

    return payload;
  });
});

declare module "fastify" {
  interface FastifyInstance {
    requireIdempotency: (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => Promise<void>;
  }
}
