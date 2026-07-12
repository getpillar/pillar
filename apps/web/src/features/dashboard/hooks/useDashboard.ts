import { useQuery } from "@tanstack/react-query";
import { analyticsApi } from "@/lib/api";
import { analyticsKeys } from "@/lib/query-keys";

export function useDashboard() {
  const { data: analyticsData, isLoading } = useQuery({
    queryKey: analyticsKeys.summary(),
    queryFn: () => analyticsApi.getSummary(),
  });

  const data = analyticsData?.data?.data;

  const projects = data?.projectBreakdown || [];
  const overview = data?.overview || {
    totalProjects: 0,
    activeProjects: 0,
    totalBudget: 0,
    totalActual: 0,
    overallUtilization: 0,
    overdueTasks: 0,
    activeTasks: 0,
    openRfis: 0,
    openIncidents: 0,
    portfolioHealth: undefined,
  };
  const recentExpenses = data?.recentExpenses || [];
  const budgetByCategory = data?.budgetByCategory || [];

  const alerts = [
    {
      id: 1,
      type: "warning",
      message: "Safety Compliance Expiring",
      project: "General Portfolio",
    },
    {
      id: 2,
      type: "info",
      message: "New submittal requires review",
      project: "Meridian Tower",
    },
  ];

  return {
    isLoading,
    data,
    projects,
    overview,
    recentExpenses,
    budgetByCategory,
    alerts,
  };
}
