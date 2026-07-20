import type { FastifyReply } from "fastify";

export const sendSuccess = <T>(reply: FastifyReply, data: T, status = 200) =>
  reply.status(status).send({ success: true as const, data });

export const sendCreated = <T>(reply: FastifyReply, data: T) =>
  sendSuccess(reply, data, 201);

export const sendAccepted = <T>(reply: FastifyReply, data: T) =>
  sendSuccess(reply, data, 202);

export const sendNotFound = (reply: FastifyReply, resource: string) =>
  reply.status(404).send({
    success: false,
    error: { code: "NOT_FOUND", message: `${resource} not found` },
  });

export const sendBadRequest = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(400).send({
    success: false,
    error: { code, message },
  });
};

export const sendUnauthorized = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(401).send({
    success: false,
    error: { code, message },
  });
};

export const sendForbidden = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(403).send({
    success: false,
    error: { code, message },
  });
};

export const sendConflict = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(409).send({
    success: false,
    error: { code, message },
  });
};
