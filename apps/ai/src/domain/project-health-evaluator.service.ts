import { prisma } from "@pillar/database";
import {
  calculateProjectHealth,
  ProjectHealthMetrics,
  ProjectAIHealthAssessment,
  AIHealthStatus,
  AIHealthTrend,
  AIHealthRiskDriver,
  AIHealthActionRecommendation,
  formatCurrency,
} from "@pillar/shared";
import { predictEvmTool } from "../mastra/tools/predict-evm.tool.js";
import { getRiskRadarTool } from "../mastra/tools/get-risk-radar.tool.js";
import {
  llmCircuitBreaker,
  isProviderOutageError,
} from "../common/circuit-breaker.js";
import { filterOutputContent, filterObjectContent } from "./guardrails.js";
import { logger } from "../common/logger.js";
import { recordLlmMetrics } from "../common/metrics.js";
import { traceAsync } from "../common/tracer.js";
import { constructionPMAgent } from "../mastra/agents/construction-pm.agent.js";

export interface EvaluateProjectHealthOptions {
  tenantId: string;
  projectId: string;
  forceFreshAi?: boolean;
}

/**
 * Computes a unified Project AI Health Assessment synthesizing EVM, Risk Radar,
 * and operational metrics, enriched by AI executive reasoning.
 */
export async function evaluateProjectAIHealth(
  options: EvaluateProjectHealthOptions,
): Promise<ProjectAIHealthAssessment> {
  const { tenantId, projectId } = options;

  return traceAsync(
    {
      name: "evaluate-project-ai-health",
      attributes: { tenantId, projectId },
    },
    async (span) => {
      // 1. Verify project existence & tenancy
      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: {
          id: true,
          name: true,
          budget: true,
          currency: true,
          startDate: true,
          estimatedEnd: true,
        },
      });

      if (!project) {
        throw new Error(`Project '${projectId}' not found or access denied`);
      }

      // 2. Fetch EVM and Risk Radar in parallel using existing tools
      const [evmExecute, riskExecute] = await Promise.all([
        predictEvmTool.execute!({ tenantId, projectId }, {} as never),
        getRiskRadarTool.execute!({ tenantId, projectId }, {} as never),
      ]);

      const evm = evmExecute as ProjectAIHealthAssessment["evm"];
      const riskRadar = riskExecute as ProjectAIHealthAssessment["riskRadar"];

      // 3. Query operational factors
      const now = new Date();
      const [
        activeTasks,
        overdueTasks,
        budgetAgg,
        openRfis,
        overdueRfis,
        criticalOverdueRfis,
        openSafetyIncidents,
        highCriticalIncidents,
        oshaRecordableIncidents,
      ] = await Promise.all([
        prisma.task.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { not: "completed" },
          },
        }),
        prisma.task.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { not: "completed" },
            dueDate: { lt: now },
          },
        }),
        prisma.budgetItem.aggregate({
          where: { projectId, tenantId, deletedAt: null },
          _sum: { estimatedCost: true, actualCost: true },
        }),
        prisma.rFI.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { notIn: ["closed", "void", "answered"] },
          },
        }),
        prisma.rFI.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { notIn: ["closed", "void", "answered"] },
            dateRequired: { lt: now },
          },
        }),
        prisma.rFI.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { notIn: ["closed", "void", "answered"] },
            dateRequired: { lt: now },
            priority: { in: ["high", "urgent"] },
          },
        }),
        prisma.safetyIncident.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { notIn: ["resolved", "closed"] },
          },
        }),
        prisma.safetyIncident.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { notIn: ["resolved", "closed"] },
            severity: { in: ["high", "critical"] },
          },
        }),
        prisma.safetyIncident.count({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            status: { notIn: ["resolved", "closed"] },
            oshaRecordable: true,
          },
        }),
      ]);

      const operationalMetrics: ProjectHealthMetrics = {
        tasks: { active: activeTasks, overdue: overdueTasks },
        budget: {
          total: Number(budgetAgg._sum.estimatedCost || project.budget || 0),
          spent: Number(budgetAgg._sum.actualCost || 0),
        },
        rfis: {
          open: openRfis,
          overdue: overdueRfis,
          criticalOverdue: criticalOverdueRfis,
        },
        safety: {
          openIncidents: openSafetyIncidents,
          highCriticalIncidents: highCriticalIncidents,
          oshaRecordable: oshaRecordableIncidents,
        },
      };

      const operationalHealthResult =
        calculateProjectHealth(operationalMetrics);

      // 4. Calculate Mathematical Composite Health Score (0 - 100)
      // EVM Component: based on CPI (cost) and SPI (schedule)
      const cpiScore = Math.max(
        0,
        Math.min(100, Math.round(evm.costPerformanceIndex * 100)),
      );
      const spiScore = Math.max(
        0,
        Math.min(100, Math.round(evm.schedulePerformanceIndex * 100)),
      );
      const evmHealthScore = Math.round(cpiScore * 0.5 + spiScore * 0.5);

      // Risk Radar Component: Inverted risk (0 risk = 100 score, 100 risk = 0 score)
      const riskHealthScore = Math.max(
        0,
        Math.min(100, Math.round(100 - riskRadar.overallScore)),
      );

      // Operational Factors Component (0-100)
      const opHealthScore = operationalHealthResult.score;

      // Composite Blend: 35% EVM, 35% Risk Radar, 30% Operational
      let compositeScore = Math.round(
        evmHealthScore * 0.35 + riskHealthScore * 0.35 + opHealthScore * 0.3,
      );

      // Safety & Critical Overrides:
      // An open OSHA recordable incident strictly caps score to 55 (Critical/Off-track)
      if (oshaRecordableIncidents > 0 && compositeScore > 55) {
        compositeScore = 55;
      }
      // Critical EVM failure (both CPI and SPI < 0.90) caps score to 58
      if (
        evm.costPerformanceIndex < 0.9 &&
        evm.schedulePerformanceIndex < 0.9 &&
        compositeScore > 58
      ) {
        compositeScore = 58;
      }

      // Determine Status & Trend
      let status: AIHealthStatus = "HEALTHY";
      if (
        compositeScore < 60 ||
        oshaRecordableIncidents > 0 ||
        evm.healthStatus === "CRITICAL"
      ) {
        status = compositeScore < 45 ? "OFF_TRACK" : "CRITICAL";
      } else if (
        compositeScore < 80 ||
        evm.costPerformanceIndex < 0.95 ||
        evm.schedulePerformanceIndex < 0.95
      ) {
        status = "AT_RISK";
      }

      let trend: AIHealthTrend = "stable";
      if (
        riskRadar.trendDirection === "improving" ||
        (evm.costVariance >= 0 && evm.scheduleVariance >= 0)
      ) {
        trend = "improving";
      } else if (
        riskRadar.trendDirection === "deteriorating" ||
        evm.costPerformanceIndex < 0.92 ||
        evm.schedulePerformanceIndex < 0.92
      ) {
        trend = "deteriorating";
      }

      // 5. Identify Key Risk Drivers
      const keyRiskDrivers: AIHealthRiskDriver[] = [];

      if (evm.costPerformanceIndex < 0.95) {
        keyRiskDrivers.push({
          id: "cpi-erosion",
          title: "Cost Performance Index (CPI) Erosion",
          severity: evm.costPerformanceIndex < 0.9 ? "critical" : "high",
          category: "cost",
          description: `CPI is currently ${evm.costPerformanceIndex.toFixed(2)}, indicating a projected cost variance at completion of -${formatCurrency(
            Math.abs(evm.varianceAtCompletion),
            project.currency || "USD",
          )}.`,
          metricImpact: `VAC: -$${Math.abs(evm.varianceAtCompletion).toLocaleString()}`,
        });
      }

      if (evm.schedulePerformanceIndex < 0.95) {
        keyRiskDrivers.push({
          id: "spi-delay",
          title: "Schedule Performance Drift",
          severity: evm.schedulePerformanceIndex < 0.9 ? "critical" : "high",
          category: "schedule",
          description: `SPI is ${evm.schedulePerformanceIndex.toFixed(2)}. Actual progress (${evm.actualProgressPercentage}%) trails planned schedule (${evm.plannedProgressPercentage}%).`,
          metricImpact: `Progress gap: ${evm.plannedProgressPercentage - evm.actualProgressPercentage}%`,
        });
      }

      if (oshaRecordableIncidents > 0 || highCriticalIncidents > 0) {
        keyRiskDrivers.push({
          id: "safety-exposure",
          title: "Open Jobsite Safety Exposure",
          severity: "critical",
          category: "safety",
          description: `Detected ${openSafetyIncidents} active safety incidents (${highCriticalIncidents} high/critical, ${oshaRecordableIncidents} OSHA recordable).`,
          metricImpact: `${openSafetyIncidents} open incidents`,
        });
      }

      if (overdueRfis > 0) {
        keyRiskDrivers.push({
          id: "rfi-stalls",
          title: "Pending RFI Bottlenecks",
          severity: criticalOverdueRfis > 0 ? "high" : "medium",
          category: "operational",
          description: `${overdueRfis} RFIs are past due (${criticalOverdueRfis} critical priority), threatening trade handoffs.`,
          metricImpact: `${overdueRfis} overdue RFIs`,
        });
      }

      if (riskRadar.complianceRiskScore >= 35) {
        keyRiskDrivers.push({
          id: "compliance-flags",
          title: "Elevated Compliance & Inspection Risk",
          severity: riskRadar.complianceRiskScore >= 50 ? "high" : "medium",
          category: "compliance",
          description: `Compound compliance risk radar is elevated at ${riskRadar.complianceRiskScore.toFixed(0)}/100 due to open permits or inspection items.`,
          metricImpact: `Risk: ${riskRadar.complianceRiskScore.toFixed(0)}/100`,
        });
      }

      // 6. Formulate Prioritized Action Recommendations
      const recommendedActions: AIHealthActionRecommendation[] = [];

      if (evm.costPerformanceIndex < 0.95) {
        recommendedActions.push({
          id: "action-reallocate-budget",
          title: "Audit Subcontractor Cost Overages & Reallocate Contingency",
          priority: evm.costPerformanceIndex < 0.9 ? "urgent" : "high",
          category: "cost",
          rationale: `With CPI at ${evm.costPerformanceIndex}, renegotiate non-critical line items or reallocate available contingency before reaching EAC ($${evm.estimateAtCompletion.toLocaleString()}).`,
          estimatedCostImpact: Math.abs(evm.varianceAtCompletion),
        });
      }

      if (evm.schedulePerformanceIndex < 0.95) {
        recommendedActions.push({
          id: "action-resequence-critical-path",
          title: "Resequence Milestone Dependencies & Authorize Overtime Crew",
          priority: evm.schedulePerformanceIndex < 0.9 ? "urgent" : "high",
          category: "schedule",
          rationale: `Close the ${evm.plannedProgressPercentage - evm.actualProgressPercentage}% progress deficit by compressing non-critical predecessor tasks and accelerating framing/MEP trades.`,
          estimatedScheduleImpactDays: Math.round(
            (1 - evm.schedulePerformanceIndex) * 30,
          ),
        });
      }

      if (oshaRecordableIncidents > 0 || highCriticalIncidents > 0) {
        recommendedActions.push({
          id: "action-safety-standdown",
          title: "Mandate Field Safety Stand-Down & Site Audit",
          priority: "urgent",
          category: "safety",
          rationale: `Resolve open high-severity incidents immediately and conduct trade supervisor safety briefings to clear OSHA risk.`,
        });
      }

      if (overdueRfis > 0) {
        recommendedActions.push({
          id: "action-rfi-escalation",
          title: "Escalate Overdue Architectural & Engineering RFIs",
          priority: criticalOverdueRfis > 0 ? "urgent" : "medium",
          category: "operational",
          rationale: `Trigger automatic executive escalation for ${overdueRfis} overdue RFIs to prevent trade remobilization claims.`,
        });
      }

      // If project is fully healthy, provide positive maintenance action
      if (recommendedActions.length === 0) {
        recommendedActions.push({
          id: "action-maintain-cadence",
          title: "Maintain Current Production Pacing & Milestone Review",
          priority: "low",
          category: "operational",
          rationale: `Project is tracking within acceptable EVM tolerance (CPI ${evm.costPerformanceIndex}, SPI ${evm.schedulePerformanceIndex}) with zero critical risk alerts.`,
        });
      }

      // 7. Generate AI Executive Summary (with deterministic fallback)
      let executiveSummary = "";
      let isAiGenerated = false;

      const deterministicSummary = generateDeterministicSummary({
        projectName: project.name,
        compositeScore,
        status,
        cpi: evm.costPerformanceIndex,
        spi: evm.schedulePerformanceIndex,
        vac: evm.varianceAtCompletion,
        riskDrivers: keyRiskDrivers,
        actions: recommendedActions,
      });

      // Attempt LLM generation if circuit breaker is available and not in test
      if (
        llmCircuitBreaker.isAvailable() &&
        process.env.NODE_ENV !== "test" &&
        !process.env.VITEST
      ) {
        const llmStart = Date.now();
        try {
          const prompt = `You are a Principal Construction Project Executive. Review the following project health metrics and generate a concise, high-impact 2-to-3 sentence executive assessment explaining root causes, cost/schedule impact, and urgent focus:

Project: "${project.name}"
Composite Health Score: ${compositeScore}/100 (${status})
Cost Performance Index (CPI): ${evm.costPerformanceIndex.toFixed(2)} (Actual Cost: $${evm.actualCost.toLocaleString()}, EAC: $${evm.estimateAtCompletion.toLocaleString()})
Schedule Performance Index (SPI): ${evm.schedulePerformanceIndex.toFixed(2)} (Actual Progress: ${evm.actualProgressPercentage}%, Planned: ${evm.plannedProgressPercentage}%)
Risk Radar Overall Score: ${riskRadar.overallScore}/100 (${riskRadar.trendDirection})
Open Critical RFIs: ${criticalOverdueRfis}
Open Safety Incidents: ${openSafetyIncidents} (${oshaRecordableIncidents} OSHA recordable)

Respond ONLY with the executive assessment paragraph. Do not add headers, bullet points, or markdown titles.`;

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 6_000);

          const response = await constructionPMAgent
            .generate(prompt, {
              abortSignal: controller.signal,
            })
            .finally(() => clearTimeout(timeoutId));

          const modelName =
            (constructionPMAgent.model as string) || "google/gemini-2.5-flash";
          const usageObj = response?.usage as
            | Record<string, number | undefined>
            | undefined;
          const inTok = usageObj?.promptTokens ?? usageObj?.inputTokens;
          const outTok = usageObj?.completionTokens ?? usageObj?.outputTokens;

          recordLlmMetrics({
            model: modelName,
            status: "success",
            cached: false,
            durationMs: Date.now() - llmStart,
            inputTokens: inTok,
            outputTokens: outTok,
          });

          const text = response?.text?.trim();
          if (text && text.length > 20) {
            executiveSummary = text;
            isAiGenerated = true;
            llmCircuitBreaker.recordSuccess();
          } else {
            executiveSummary = deterministicSummary;
          }
        } catch (err: unknown) {
          recordLlmMetrics({
            model:
              (constructionPMAgent.model as string) ||
              "google/gemini-2.5-flash",
            status: "failed",
            cached: false,
            durationMs: Date.now() - llmStart,
          });
          if (isProviderOutageError(err)) {
            llmCircuitBreaker.recordFailure(err);
          }
          logger.warn(
            { err, projectId, tenantId },
            "LLM executive summary generation failed; using deterministic health summary fallback",
          );
          executiveSummary = deterministicSummary;
        }
      } else {
        executiveSummary = deterministicSummary;
      }

      // 8. Apply Output Guardrails (PII & Secret Filtering)
      const sanitizedSummaryResult = filterOutputContent(executiveSummary);
      const sanitizedSummary = sanitizedSummaryResult.filteredText;

      const sanitizedActionsResult = filterObjectContent(recommendedActions);
      const sanitizedActions = sanitizedActionsResult.filteredObj;

      const sanitizedDriversResult = filterObjectContent(keyRiskDrivers);
      const sanitizedDrivers = sanitizedDriversResult.filteredObj;

      span.attributes.compositeScore = compositeScore;
      span.attributes.status = status;
      span.attributes.isAiGenerated = isAiGenerated;

      return {
        projectId: project.id,
        projectName: project.name,
        compositeScore,
        status,
        trend,
        confidenceScore: isAiGenerated ? 95 : 88,
        generatedAt: new Date().toISOString(),
        isAiGenerated,
        evm,
        riskRadar,
        operationalFactors: {
          scheduleScore: operationalHealthResult.factors.schedule,
          budgetScore: operationalHealthResult.factors.budget,
          rfiScore: operationalHealthResult.factors.rfi,
          safetyScore: operationalHealthResult.factors.safety,
          activeTasks,
          overdueTasks,
          openRfis,
          overdueRfis,
          openSafetyIncidents,
          highCriticalIncidents,
        },
        executiveSummary: sanitizedSummary,
        keyRiskDrivers: sanitizedDrivers,
        recommendedActions: sanitizedActions,
      };
    },
  );
}

function generateDeterministicSummary(params: {
  projectName: string;
  compositeScore: number;
  status: AIHealthStatus;
  cpi: number;
  spi: number;
  vac: number;
  riskDrivers: AIHealthRiskDriver[];
  actions: AIHealthActionRecommendation[];
}): string {
  const {
    projectName,
    compositeScore,
    status,
    cpi,
    spi,
    vac,
    riskDrivers,
    actions,
  } = params;

  let performanceSentence = "";
  if (cpi >= 1.0 && spi >= 1.0) {
    performanceSentence = `Project '${projectName}' is performing efficiently with CPI ${cpi.toFixed(2)} and SPI ${spi.toFixed(2)}.`;
  } else if (cpi < 0.95 && spi < 0.95) {
    performanceSentence = `Project '${projectName}' is facing dual pressures with CPI at ${cpi.toFixed(2)} and schedule pacing lagging at SPI ${spi.toFixed(2)}.`;
  } else if (cpi < 0.95) {
    performanceSentence = `Project '${projectName}' is tracking behind budget targets with CPI ${cpi.toFixed(2)} (projected VAC: -$${Math.abs(vac).toLocaleString()}), while schedule adherence remains stable at SPI ${spi.toFixed(2)}.`;
  } else {
    performanceSentence = `Project '${projectName}' is trailing planned schedule targets with SPI ${spi.toFixed(2)}, though budgetary costs remain controlled at CPI ${cpi.toFixed(2)}.`;
  }

  const primaryDriver = riskDrivers[0];
  const driverSentence = primaryDriver
    ? `The primary risk factor is ${primaryDriver.title.toLowerCase()}, requiring active oversight.`
    : "No critical operational bottlenecks or safety liabilities are currently flagged.";

  const primaryAction = actions[0];
  const actionSentence = primaryAction
    ? `Recommended corrective priority: ${primaryAction.title.toLowerCase()}.`
    : "Maintain regular milestone reviews and continue current field production cadence.";

  return `${performanceSentence} Current composite health score is ${compositeScore}/100 (${status}). ${driverSentence} ${actionSentence}`;
}
