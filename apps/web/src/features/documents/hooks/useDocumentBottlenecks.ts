import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { documentBottleneckApi } from "@/lib/api/documents.api";
import { documentKeys } from "@/lib/query-keys";
import type {
  DocumentApprovalBottleneckResponse,
  DocumentApprovalBottleneckSummary,
  ReviewerBottleneckItem,
} from "@pillar/shared";

export interface EnrichedReviewerBottleneck extends ReviewerBottleneckItem {
  riskLevel: "low" | "medium" | "high" | "critical";
  backlogShare: number;
}

export function useDocumentBottlenecks(initialProjectId?: string) {
  const [projectId, setProjectId] = useState<string | undefined>(
    initialProjectId,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [remindStatus, setRemindStatus] = useState<{
    success?: boolean;
    message?: string;
    remindedCount?: number;
  } | null>(null);

  const queryClient = useQueryClient();

  const summaryQuery = useQuery({
    queryKey: documentKeys.bottlenecks(projectId),
    queryFn: async () => {
      const res = await documentBottleneckApi.getSummary(projectId);
      return res.data as DocumentApprovalBottleneckResponse;
    },
    staleTime: 30000,
  });

  const remindMutation = useMutation({
    mutationFn: async () => {
      const res = await documentBottleneckApi.sendReminders(projectId);
      return res.data as { remindedCount: number; totalPendingStalled: number };
    },
    onSuccess: (data) => {
      setRemindStatus({
        success: true,
        message:
          data.remindedCount > 0
            ? `Successfully dispatched automated reminders for ${data.remindedCount} stalled approval(s).`
            : "No stalled approvals (>= 5 days) found requiring notification.",
        remindedCount: data.remindedCount,
      });
      queryClient.invalidateQueries({
        queryKey: documentKeys.bottlenecks(projectId),
      });
    },
    onError: (err: Error) => {
      setRemindStatus({
        success: false,
        message: err.message || "Failed to trigger approval reminders.",
      });
    },
  });

  const summary: DocumentApprovalBottleneckSummary = summaryQuery.data
    ?.summary ?? {
    totalPendingCount: 0,
    totalResolvedCount: 0,
    avgTurnaroundDays: 0,
    targetTurnaroundDays: 5,
    agingDistribution: {
      bucket0To3: 0,
      bucket4To7: 0,
      bucket8To14: 0,
      bucket15Plus: 0,
    },
    reviewerBottlenecks: [],
  };

  const totalPending = summary.totalPendingCount;
  const totalResolved = summary.totalResolvedCount;
  const totalReviewedOrPending = totalPending + totalResolved;
  const resolutionRate =
    totalReviewedOrPending > 0
      ? Math.round((totalResolved / totalReviewedOrPending) * 100)
      : 100;

  const isTurnaroundWithinSla =
    summary.avgTurnaroundDays <= summary.targetTurnaroundDays;

  // Aging distribution with percentages
  const agingTotal =
    summary.agingDistribution.bucket0To3 +
    summary.agingDistribution.bucket4To7 +
    summary.agingDistribution.bucket8To14 +
    summary.agingDistribution.bucket15Plus;

  const agingBreakdown = {
    onTrack: {
      count: summary.agingDistribution.bucket0To3,
      pct:
        agingTotal > 0
          ? Math.round(
              (summary.agingDistribution.bucket0To3 / agingTotal) * 100,
            )
          : 0,
    },
    approaching: {
      count: summary.agingDistribution.bucket4To7,
      pct:
        agingTotal > 0
          ? Math.round(
              (summary.agingDistribution.bucket4To7 / agingTotal) * 100,
            )
          : 0,
    },
    delayed: {
      count: summary.agingDistribution.bucket8To14,
      pct:
        agingTotal > 0
          ? Math.round(
              (summary.agingDistribution.bucket8To14 / agingTotal) * 100,
            )
          : 0,
    },
    critical: {
      count: summary.agingDistribution.bucket15Plus,
      pct:
        agingTotal > 0
          ? Math.round(
              (summary.agingDistribution.bucket15Plus / agingTotal) * 100,
            )
          : 0,
    },
  };

  const criticalAndDelayedCount =
    summary.agingDistribution.bucket8To14 +
    summary.agingDistribution.bucket15Plus;

  // Enriched Reviewers
  const enrichedReviewers: EnrichedReviewerBottleneck[] =
    summary.reviewerBottlenecks.map((reviewer) => {
      let riskLevel: "low" | "medium" | "high" | "critical" = "low";
      if (reviewer.delayedCount >= 3 || reviewer.avgDaysPending >= 14) {
        riskLevel = "critical";
      } else if (reviewer.delayedCount >= 1 || reviewer.avgDaysPending >= 8) {
        riskLevel = "high";
      } else if (reviewer.totalPending >= 3 || reviewer.avgDaysPending >= 5) {
        riskLevel = "medium";
      }

      const backlogShare =
        totalPending > 0
          ? Math.round((reviewer.totalPending / totalPending) * 100)
          : 0;

      return {
        ...reviewer,
        riskLevel,
        backlogShare,
      };
    });

  // Filtered Reviewers
  const filteredReviewers = enrichedReviewers.filter((rev) => {
    const matchesSearch =
      !searchQuery.trim() ||
      (rev.reviewerName &&
        rev.reviewerName.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (rev.reviewerRole &&
        rev.reviewerRole.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesRole =
      roleFilter === "ALL" ||
      (rev.reviewerRole &&
        rev.reviewerRole.toLowerCase() === roleFilter.toLowerCase());

    return matchesSearch && matchesRole;
  });

  const reviewersWithDelaysCount = enrichedReviewers.filter(
    (r) => r.delayedCount > 0,
  ).length;

  return {
    projectId,
    setProjectId,
    searchQuery,
    setSearchQuery,
    roleFilter,
    setRoleFilter,
    remindStatus,
    setRemindStatus,
    summary,
    totalPending,
    totalResolved,
    resolutionRate,
    isTurnaroundWithinSla,
    agingBreakdown,
    criticalAndDelayedCount,
    enrichedReviewers,
    filteredReviewers,
    reviewersWithDelaysCount,
    isLoading: summaryQuery.isLoading,
    isError: summaryQuery.isError,
    error: summaryQuery.error,
    refetch: summaryQuery.refetch,
    remindMutation,
    sendReminders: () => remindMutation.mutate(),
    isReminding: remindMutation.isPending,
  };
}
