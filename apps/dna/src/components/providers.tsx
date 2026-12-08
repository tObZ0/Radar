"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useState } from "react";
import { TipProvider } from "@/components/ui/primitives";

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && !("status" in (e as object) && [400, 402, 403, 404].includes((e as unknown as { status: number }).status)), refetchOnWindowFocus: false } } }));
  return (
    <QueryClientProvider client={qc}>
      <MotionConfig reducedMotion="user">
        <TipProvider>{children}</TipProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
