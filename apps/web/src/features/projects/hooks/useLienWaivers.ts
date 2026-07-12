import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { projectKeys } from "@/lib/query-keys";
import { lienWaiversApi } from "@/lib/api";

export function useLienWaivers() {
  const { id } = useParams<{ id: string }>();

  const { data: response, isLoading } = useQuery({
    queryKey: projectKeys.lienWaivers(id!),
    queryFn: () => lienWaiversApi.list(id!),
    enabled: !!id,
  });

  const waivers = response?.data?.data || [];

  return {
    id,
    isLoading,
    waivers,
  };
}
