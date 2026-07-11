import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { lienWaiversApi } from "@/lib/api";

export function useLienWaivers() {
  const { id } = useParams<{ id: string }>();

  const { data: response, isLoading } = useQuery({
    queryKey: ["project-lien-waivers", id],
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
