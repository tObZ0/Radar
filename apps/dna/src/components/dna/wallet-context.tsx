"use client";
import { createContext, useContext } from "react";
import type { ProfileDto, ProfileResponse } from "@/lib/client/types";

export interface WalletCtx {
  network: string;
  address: string;
  profile: ProfileDto;
  data: ProfileResponse;
  refetch: () => void;
}
export const WalletContext = createContext<WalletCtx | null>(null);
export function useWallet() {
  const c = useContext(WalletContext);
  if (!c) throw new Error("useWallet outside WalletContext");
  return c;
}
