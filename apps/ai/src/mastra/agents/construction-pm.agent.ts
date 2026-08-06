import { Agent } from "@mastra/core/agent";
import { getProjectContextTool } from "../tools/get-project-context.tool.js";
import { getScheduleImpactTool } from "../tools/get-schedule-impact.tool.js";
import { getBudgetStatusTool } from "../tools/get-budget-status.tool.js";
import { getRiskRadarTool } from "../tools/get-risk-radar.tool.js";
import { getActiveRfisTool } from "../tools/get-active-rfis.tool.js";
import { createIntelligenceCardTool } from "../tools/create-intelligence-card.tool.js";
import { searchDocumentsTool } from "../tools/search-documents.tool.js";
import { analyzeChangeOrderImpactTool } from "../tools/analyze-change-order-impact.tool.js";
import { analyzeWeatherScheduleImpactTool } from "../tools/analyze-weather-schedule-impact.tool.js";
import { predictEvmTool } from "../tools/predict-evm.tool.js";
import { manageProjectMemoryTool } from "../tools/manage-project-memory.tool.js";
import { analyzeOrgPatternsTool } from "../tools/analyze-org-patterns.tool.js";
import { detectPredictiveBottlenecksTool } from "../tools/detect-predictive-bottlenecks.tool.js";
import { extractSubmittalLogTasksTool } from "../tools/extract-submittal-log-tasks.tool.js";
import { evaluateAutonomousActionTool } from "../tools/evaluate-autonomous-action.tool.js";
import { CONSTRUCTION_PM_INSTRUCTIONS } from "../../domain/prompt-templates.js";
import { pillarAIConfig } from "@pillar/config";

export const constructionPMAgent = new Agent({
  id: "construction-pm",
  name: "PillarAI Construction Project Manager",
  model: `${pillarAIConfig.llmProvider}/${pillarAIConfig.model}`,
  instructions: CONSTRUCTION_PM_INSTRUCTIONS,
  tools: {
    getProjectContext: getProjectContextTool,
    getScheduleImpact: getScheduleImpactTool,
    getBudgetStatus: getBudgetStatusTool,
    getRiskRadar: getRiskRadarTool,
    getActiveRfis: getActiveRfisTool,
    createIntelligenceCard: createIntelligenceCardTool,
    searchDocuments: searchDocumentsTool,
    analyzeChangeOrderImpact: analyzeChangeOrderImpactTool,
    analyzeWeatherScheduleImpact: analyzeWeatherScheduleImpactTool,
    predictEvm: predictEvmTool,
    manageProjectMemory: manageProjectMemoryTool,
    analyzeOrgPatterns: analyzeOrgPatternsTool,
    detectPredictiveBottlenecks: detectPredictiveBottlenecksTool,
    extractSubmittalLogTasks: extractSubmittalLogTasksTool,
    evaluateAutonomousAction: evaluateAutonomousActionTool,
  },
});
