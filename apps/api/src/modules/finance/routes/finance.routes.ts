import type { FastifyPluginAsync } from "fastify";
import { lienWaiverRoutes } from "./lien-waiver.routes.js";
import { cashFlowRoutes } from "./cashflow.routes.js";

export const financeRoutes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(lienWaiverRoutes);
  await fastify.register(cashFlowRoutes);
};
