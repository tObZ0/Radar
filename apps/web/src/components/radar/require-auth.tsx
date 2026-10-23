"use client";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Lock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useSession } from "./providers";
import { LoadingRows } from "./states";

/** Gate for protected pages. Server routes enforce auth independently. */
export function RequireAuth({ children, feature }: { children: React.ReactNode; feature: string }) {
  const { data, isLoading } = useSession();
  if (isLoading) return <LoadingRows />;
  if (!data)
    return (
      <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center" data-testid="auth-required">
        <Lock className="size-6 text-muted" />
        <p className="font-medium">Sign in to use {feature}</p>
        <p className="max-w-md text-sm text-muted">Connect a wallet and sign a Sign-In with Ethereum message. It is free, sends no transaction, and RADAR never asks for keys or seed phrases.</p>
        <ConnectButton label="Connect wallet" />
      </Card>
    );
  return <>{children}</>;
}
