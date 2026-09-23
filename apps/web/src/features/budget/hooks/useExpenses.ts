import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { expenseApi } from "@/lib/api";
import { budgetKeys } from "@/lib/query-keys";
import type { Expense } from "@pillar/shared";
import { toast } from "sonner";

export function useExpenses() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: budgetKeys.expensesList(statusFilter),
    queryFn: () => {
      const params: Record<string, string> = {};
      if (statusFilter !== "all") params.status = statusFilter;
      return expenseApi.list(params).then((res) => res.data);
    },
  });

  const expenses = data?.data || [];

  const filteredExpenses = expenses.filter((expense: Expense) => {
    if (!search) return true;
    const lowerSearch = search.toLowerCase();
    return (
      (expense.description?.toLowerCase() || "").includes(lowerSearch) ||
      (expense.vendor?.toLowerCase() || "").includes(lowerSearch) ||
      (expense.project?.name?.toLowerCase() || "").includes(lowerSearch)
    );
  });

  const generateReport = () => {
    // Demo function for exporting to CSV/PDF
    toast.info("Expense report export started...");
  };

  return {
    isModalOpen,
    setIsModalOpen,
    statusFilter,
    setStatusFilter,
    search,
    setSearch,
    isLoading,
    expenses,
    filteredExpenses,
    generateReport,
  };
}
