import type { FastifyPluginAsync } from "fastify";
import { lienWaiverRoutes } from "./lien-waiver.routes.js";
import { cashFlowRoutes } from "./cashflow.routes.js";
import { enterpriseFinanceRoutes } from "./enterprise-finance.routes.js";
import { taxAndApprovalsRoutes } from "./tax-and-approvals.routes.js";

export const financeRoutes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(lienWaiverRoutes);
  await fastify.register(cashFlowRoutes);
  await fastify.register(enterpriseFinanceRoutes);
  await fastify.register(taxAndApprovalsRoutes);
};
