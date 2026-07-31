import { Mastra } from "@mastra/core";
import { constructionPMAgent } from "./agents/construction-pm.agent.js";
import { analyzeDomainEventWorkflow } from "./workflows/analyze-domain-event.workflow.js";

export const mastra = new Mastra({
  agents: { constructionPMAgent },
  workflows: { analyzeDomainEventWorkflow },
});
