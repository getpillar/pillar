import { useState, useCallback, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CreateLedgerEntryPayload,
  LedgerEntryType,
  LedgerSourceCategory,
} from "@pillar/shared";
import { ledgerApi } from "@/lib/api/ledger.api";
import { financeKeys } from "@/lib/query-keys";
import { useProjectsList } from "@/features/projects/hooks/useProjects";

export function useLedger() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const queryClient = useQueryClient();

  // Project selection: from route or local state
  const { projects, isLoading: isLoadingProjects } = useProjectsList();
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");

  const activeProjectId = useMemo(() => {
    if (routeProjectId) return routeProjectId;
    if (selectedProjectId) return selectedProjectId;
    if (projects && projects.length > 0) return projects[0].id;
    return "";
  }, [routeProjectId, selectedProjectId, projects]);

  // Filters and pagination state
  const [search, setSearch] = useState("");
  const [entryType, setEntryType] = useState<LedgerEntryType | "ALL">("ALL");
  const [sourceCategory, setSourceCategory] = useState<
    LedgerSourceCategory | "ALL"
  >("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Compute filter params for API
  const queryParams = useMemo(() => {
    const params: {
      limit: number;
      offset: number;
      search?: string;
      entryType?: LedgerEntryType;
      sourceCategory?: LedgerSourceCategory;
      startDate?: string;
      endDate?: string;
    } = {
      limit: pageSize,
      offset: (page - 1) * pageSize,
    };

    if (search.trim()) params.search = search.trim();
    if (entryType !== "ALL") params.entryType = entryType;
    if (sourceCategory !== "ALL") params.sourceCategory = sourceCategory;
    if (startDate) params.startDate = new Date(startDate).toISOString();
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      params.endDate = end.toISOString();
    }

    return params;
  }, [page, pageSize, search, entryType, sourceCategory, startDate, endDate]);

  // Query project ledger
  const {
    data: ledgerData,
    isLoading: isLoadingLedger,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: financeKeys.ledger(activeProjectId, queryParams),
    queryFn: () => ledgerApi.getProjectLedger(activeProjectId, queryParams),
    enabled: !!activeProjectId,
  });

  // Mutation to record manual entry / adjustment
  const createEntryMutation = useMutation({
    mutationFn: (payload: Omit<CreateLedgerEntryPayload, "projectId">) =>
      ledgerApi.createEntry(activeProjectId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.all,
      });
      setIsRecordModalOpen(false);
    },
  });

  // Export CSV handler
  const handleExportCsv = useCallback(async () => {
    if (!activeProjectId) return;
    try {
      setIsExporting(true);
      const blob = await ledgerApi.exportCsv(activeProjectId, {
        search: queryParams.search,
        entryType: queryParams.entryType,
        sourceCategory: queryParams.sourceCategory,
        startDate: queryParams.startDate,
        endDate: queryParams.endDate,
      });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute(
        "download",
        `project_${activeProjectId.slice(0, 8)}_ledger_${new Date().toISOString().split("T")[0]}.csv`,
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to export financial ledger CSV:", err);
    } finally {
      setIsExporting(false);
    }
  }, [activeProjectId, queryParams]);

  // Reset filters
  const resetFilters = useCallback(() => {
    setSearch("");
    setEntryType("ALL");
    setSourceCategory("ALL");
    setStartDate("");
    setEndDate("");
    setPage(1);
  }, []);

  const totalPages = useMemo(() => {
    if (!ledgerData?.totalCount) return 1;
    return Math.ceil(ledgerData.totalCount / pageSize);
  }, [ledgerData?.totalCount, pageSize]);

  return {
    routeProjectId,
    activeProjectId,
    selectedProjectId,
    setSelectedProjectId,
    projects: projects || [],
    isLoadingProjects,

    // Ledger Data
    records: ledgerData?.records || [],
    totalCount: ledgerData?.totalCount || 0,
    balance: ledgerData ? ledgerData.balance : 0,
    totalCredits: ledgerData ? ledgerData.totalCredits : 0,
    totalDebits: ledgerData ? ledgerData.totalDebits : 0,
    currency: ledgerData?.currency,
    hasMixedCurrencies: ledgerData?.hasMixedCurrencies ?? false,
    totalsByCurrency: ledgerData?.totalsByCurrency ?? [],
    isLoading: isLoadingLedger || isLoadingProjects,
    isFetching,
    error,
    refetch,

    // Filters
    search,
    setSearch: (val: string) => {
      setSearch(val);
      setPage(1);
    },
    entryType,
    setEntryType: (val: LedgerEntryType | "ALL") => {
      setEntryType(val);
      setPage(1);
    },
    sourceCategory,
    setSourceCategory: (val: LedgerSourceCategory | "ALL") => {
      setSourceCategory(val);
      setPage(1);
    },
    startDate,
    setStartDate: (val: string) => {
      setStartDate(val);
      setPage(1);
    },
    endDate,
    setEndDate: (val: string) => {
      setEndDate(val);
      setPage(1);
    },
    resetFilters,

    // Pagination
    page,
    setPage,
    pageSize,
    totalPages,

    // Actions & Modal
    isRecordModalOpen,
    setIsRecordModalOpen,
    createEntryMutation,
    handleExportCsv,
    isExporting,
  };
}
