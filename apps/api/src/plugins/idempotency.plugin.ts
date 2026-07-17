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

      // Check if key exists
      const existing = await redis.get(redisKey);

      if (existing) {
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
          for (const [key, value] of Object.entries(parsed.headers)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            reply.header(key, value as any);
          }
          return reply.send(parsed.body);
        }
      }

      // Mark as in-progress
      await redis.set(
        redisKey,
        JSON.stringify({ status: "IN_PROGRESS" }),
        "EX",
        86400, // Expire in 24 hours
      );
    },
  );

  // We use onSend hook globally, but we only intercept if the idempotency-key header is present
  fastify.addHook("onSend", async (request, reply, payload) => {
    const idempotencyKey = request.headers["idempotency-key"] as
      | string
      | undefined;
    const tenantId = request.tenantId;

    // Only cache if the requireIdempotency guard allowed it through and set IN_PROGRESS
    if (idempotencyKey && tenantId && reply.statusCode < 500) {
      const redisKey = `idempotency:${tenantId}:${idempotencyKey}`;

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
