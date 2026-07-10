import { describe, it, expect } from "vitest";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendUnauthorized,
  sendForbidden,
} from "../../common/utils/response.util.js";
import type { FastifyReply } from "fastify";

describe("Response Utils", () => {
  // Simple mock for FastifyReply
  const mockReply = () => {
    const reply = {
      statusCode: 200,
      payload: null as unknown,
      status: function (code: number) {
        this.statusCode = code;
        return this;
      },
      send: function (payload: unknown) {
        this.payload = payload;
        return this;
      },
    };
    return reply as unknown as FastifyReply & {
      statusCode: number;
      payload: unknown;
    };
  };

  it("sendSuccess", () => {
    const reply = mockReply();
    sendSuccess(reply, { id: 1 });

    expect(reply.statusCode).toBe(200);
    expect(reply.payload).toEqual({ success: true, data: { id: 1 } });
  });

  it("sendCreated", () => {
    const reply = mockReply();
    sendCreated(reply, { id: 2 });

    expect(reply.statusCode).toBe(201);
    expect(reply.payload).toEqual({ success: true, data: { id: 2 } });
  });

  it("sendNotFound", () => {
    const reply = mockReply();
    sendNotFound(reply, "User");

    expect(reply.statusCode).toBe(404);
    expect(reply.payload).toEqual({
      success: false,
      error: { code: "NOT_FOUND", message: "User not found" },
    });
  });

  it("sendBadRequest", () => {
    const reply = mockReply();
    sendBadRequest(reply, "INVALID_INPUT", "Bad format");

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toEqual({
      success: false,
      error: { code: "INVALID_INPUT", message: "Bad format" },
    });
  });

  it("sendUnauthorized", () => {
    const reply = mockReply();
    sendUnauthorized(reply, "TOKEN_EXPIRED", "Token is dead");

    expect(reply.statusCode).toBe(401);
    expect(reply.payload).toEqual({
      success: false,
      error: { code: "TOKEN_EXPIRED", message: "Token is dead" },
    });
  });

  it("sendForbidden", () => {
    const reply = mockReply();
    sendForbidden(reply, "NO_ACCESS", "Not allowed");

    expect(reply.statusCode).toBe(403);
    expect(reply.payload).toEqual({
      success: false,
      error: { code: "NO_ACCESS", message: "Not allowed" },
    });
  });
});
