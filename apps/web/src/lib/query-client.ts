import { QueryClient } from "@tanstack/react-query";

export const REACT_QUERY_CACHE_KEY = "REACT_QUERY_OFFLINE_CACHE";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 1000 * 60 * 60 * 24 * 7, // 7 days
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});
