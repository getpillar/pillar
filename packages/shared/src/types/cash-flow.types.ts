export interface CashFlowForecast {
  id: string;
  tenantId: string;
  projectId: string;
  forecastDate: string; // ISO Date
  
  dailyProjections: DailyCashProjection[];
  cashGapAlerts: CashGapAlert[];
  recommendations: CashFlowRecommendation[];
  
  createdAt: string;
  updatedAt: string;
}

export interface DailyCashProjection {
  date: string; // ISO Date (YYYY-MM-DD)
  projectedCashPosition: number;
  inflows: number;
  outflows: number;
}

export interface CashGapAlert {
  date: string; // ISO Date
  amount: number;
  description: string;
}

export interface CashFlowRecommendation {
  action: string;
  impact: number;
  description: string;
}
