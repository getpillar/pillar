// PillarAI Shared Domain Events & M2M Interface Types

export type DomainEventType =
  | "TASK_DELAYED"
  | "PO_STATUS_CHANGED"
  | "BUDGET_OVERRUN"
  | "RFI_OVERDUE"
  | "SAFETY_INCIDENT_REPORTED"
  | "CHANGE_ORDER_APPROVED"
  | "INSPECTION_FAILED"
  | "PERMIT_EXPIRING";

export interface DomainEventActor {
  userId: string;
  role: string;
}

export interface DomainEvent<T = Record<string, unknown>> {
  eventId: string;
  eventType: DomainEventType;
  tenantId: string;
  projectId?: string | null;
  timestamp: string;
  version: string;
  actor?: DomainEventActor | null;
  data: T;
}

export type IntelligenceCardSeverity =
  | "critical"
  | "high"
  | "medium"
  | "low"
  | "info";

export type IntelligenceCardStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "expired"
  | "auto_resolved";

export type RecommendedActionType =
  | "EXPEDITE_PO"
  | "RESEQUENCE_SCHEDULE"
  | "REALLOCATE_BUDGET"
  | "REQUEST_RFI_ESCALATION"
  | "SCHEDULE_SAFETY_INSPECTION";

export interface RecommendedAction {
  actionId: string;
  label: string;
  type: RecommendedActionType;
  estimatedCost: number;
  estimatedScheduleImpactDays: number;
  riskLevel: IntelligenceCardSeverity;
  payload: Record<string, unknown>;
}

export interface IntelligenceCardAnalysis {
  scheduleImpactDays?: number;
  financialImpactAmount?: number;
  ldExposureAmount?: number;
  affectedMilestones?: string[];
  riskCategory?: string;
  causalChain?: string[];
}

export interface IntelligenceCard {
  id: string;
  tenantId: string;
  projectId: string;
  cardType: string;
  title: string;
  severity: IntelligenceCardSeverity;
  summary: string;
  analysis: IntelligenceCardAnalysis;
  recommendedActions: RecommendedAction[];
  sourceEventId?: string | null;
  status: IntelligenceCardStatus;
  reviewedById?: string | null;
  reviewedAt?: Date | string | null;
  expiresAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface CreateIntelligenceCardInput {
  tenantId: string;
  projectId: string;
  cardType: string;
  title: string;
  severity: IntelligenceCardSeverity;
  summary: string;
  analysis: IntelligenceCardAnalysis;
  recommendedActions: RecommendedAction[];
  sourceEventId?: string;
  expiresAt?: string;
}

export interface PillarAIJobPayload {
  eventId: string;
  tenantId: string;
  projectId?: string;
  eventType: DomainEventType;
}

export type PillarAIRunLogStatus =
  | "success"
  | "skipped"
  | "failed"
  | "guardrail_rejected";

export interface PillarAIRunLog {
  id: string;
  tenantId: string;
  projectId?: string | null;
  triggerEventId?: string | null;
  status: PillarAIRunLogStatus;
  durationMs: number;
  modelUsed: string;
  promptHash?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  estimatedCostUsd?: number | null;
  resultCardId?: string | null;
  error?: string | null;
  createdAt: Date | string;
}

export interface AIConversation {
  id: string;
  tenantId: string;
  projectId?: string | null;
  userId: string;
  title: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  messages?: AIMessage[];
  _count?: {
    messages: number;
  };
}

export interface AIMessage {
  id: string;
  conversationId: string;
  tenantId: string;
  role: "user" | "assistant" | "system";
  content: string;
  modelUsed?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  estimatedCostUsd?: number | null;
  durationMs?: number | null;
  runId?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: Date | string;
}

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface AIChatInput {
  projectId: string;
  message: string;
  conversationId?: string;
  history?: ChatMessage[];
  stream?: boolean;
}

export type AIChatStreamEvent =
  | { type: "start"; conversationId: string }
  | { type: "token"; token: string }
  | {
      type: "done";
      response: string;
      conversationId: string;
      messageId?: string;
      usage?: {
        inputTokens?: number;
        outputTokens?: number;
        estimatedCostUsd?: number;
      };
      runId?: string;
      durationMs?: number;
      timestamp: string;
    }
  | { type: "error"; error: string };

export interface AIChatResponse {
  response: string;
  conversationId?: string;
  messageId?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    estimatedCostUsd?: number;
  };
  runId?: string;
  durationMs?: number;
  timestamp: string;
}

export type DocumentCategoryType =
  | "contract"
  | "spec"
  | "submittal"
  | "blueprint"
  | "general";

export interface EmbedDocumentInput {
  projectId?: string;
  documentId: string;
  documentName: string;
  documentType?: DocumentCategoryType;
  content: string;
}

export interface EmbedDocumentResponse {
  success: boolean;
  documentId: string;
  chunksIngested: number;
  message: string;
}

export interface EmbedDocumentJobData {
  tenantId: string;
  projectId?: string;
  documentId: string;
  documentName: string;
  documentType?: string;
  storagePath?: string | null;
  mimeType?: string | null;
  tags?: string[];
  versionNumber?: number;
  userId?: string | null;
}

export interface DocumentSearchResult {
  documentId: string;
  documentName: string;
  documentType: string;
  chunkIndex: number;
  content: string;
  score: number;
}

export interface AICostAggregationParams {
  projectId?: string;
  startDate?: string;
  endDate?: string;
}

export interface ModelCostBreakdown {
  model: string;
  costUsd: number;
  runs: number;
  inputTokens: number;
  outputTokens: number;
}

export interface DailyCostBreakdown {
  date: string;
  costUsd: number;
  runs: number;
  inputTokens: number;
  outputTokens: number;
}

export interface AICostAggregationResponse {
  totalCostUsd: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalRuns: number;
  successRate: number;
  avgDurationMs: number;
  breakdownByModel: ModelCostBreakdown[];
  dailyCosts: DailyCostBreakdown[];
}

// Project Health Score Assessment Types (EVM + Risk Radar + AI Synthesis)

export type AIHealthStatus = "HEALTHY" | "AT_RISK" | "CRITICAL" | "OFF_TRACK";
export type AIHealthTrend = "improving" | "stable" | "deteriorating";

export interface AIHealthRiskDriver {
  id: string;
  title: string;
  severity: "critical" | "high" | "medium" | "low";
  category: "schedule" | "cost" | "safety" | "compliance" | "operational";
  description: string;
  metricImpact?: string;
}

export interface AIHealthActionRecommendation {
  id: string;
  title: string;
  priority: "urgent" | "high" | "medium" | "low";
  category: string;
  rationale: string;
  estimatedScheduleImpactDays?: number;
  estimatedCostImpact?: number;
}

export interface ProjectAIHealthAssessment {
  projectId: string;
  projectName: string;
  compositeScore: number; // 0-100
  status: AIHealthStatus;
  trend: AIHealthTrend;
  confidenceScore: number; // 0-100
  generatedAt: string;
  isAiGenerated: boolean;
  evm: {
    budgetAtCompletion: number;
    plannedValue: number;
    earnedValue: number;
    actualCost: number;
    costVariance: number;
    scheduleVariance: number;
    costPerformanceIndex: number;
    schedulePerformanceIndex: number;
    estimateAtCompletion: number;
    varianceAtCompletion: number;
    toCompletePerformanceIndex: number;
    healthStatus: "HEALTHY" | "COST_OVERRUN" | "SCHEDULE_DELAY" | "CRITICAL";
    plannedProgressPercentage: number;
    actualProgressPercentage: number;
    forecastSummary: string;
  };
  riskRadar: {
    overallScore: number;
    trendDirection: string;
    scheduleRiskScore: number;
    financialRiskScore: number;
    safetyRiskScore: number;
    complianceRiskScore: number;
    snapshotDate: string | null;
  };
  operationalFactors: {
    scheduleScore: number;
    budgetScore: number;
    rfiScore: number;
    safetyScore: number;
    activeTasks: number;
    overdueTasks: number;
    openRfis: number;
    overdueRfis: number;
    openSafetyIncidents: number;
    highCriticalIncidents: number;
  };
  executiveSummary: string;
  keyRiskDrivers: AIHealthRiskDriver[];
  recommendedActions: AIHealthActionRecommendation[];
}
