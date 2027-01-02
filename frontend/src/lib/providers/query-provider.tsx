"use client";

import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SESSION_ENDED } from "@/lib/api";

interface QueryProviderProps {
  children: React.ReactNode;
}

/** The next person in this tab must not see what was loaded for the one before. */
export function forgetOnSessionEnd(queryClient: QueryClient) {
  const forget = () => queryClient.clear();
  window.addEventListener(SESSION_ENDED, forget);
  return () => window.removeEventListener(SESSION_ENDED, forget);
}

export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000, // 30 seconds
            gcTime: 5 * 60 * 1000, // 5 minutes
            retry: 1,
            refetchOnWindowFocus: false,
          },
          mutations: {
            retry: 0,
          },
        },
      })
  );

  useEffect(() => forgetOnSessionEnd(queryClient), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}
