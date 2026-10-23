"use client";
import * as A from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";

const items = [
  ["Where does RADAR's data come from?", "Contract state, balances, logs and blocks are read directly from each network's JSON-RPC. Verification status, transaction history and holder lists come from explorer APIs (Blockscout, Etherscan). Each value in the interface carries its source."],
  ["Why do some values show as unavailable?", "RADAR never fills gaps with estimates. If a price has no sufficiently liquid pool, a chain has no configured DEX, or a provider is down, you see an unavailable state with the reason."],
  ["Is Robinhood Chain the same as the Robinhood app?", "No. Robinhood Chain is an Ethereum layer-2 network. RADAR reads it like any other EVM chain and has no connection to Robinhood brokerage accounts."],
  ["Does a low risk score mean a token is safe?", "No. The score sums detected risk indicators with published weights. Absence of indicators is not proof of safety — static checks cannot see every behaviour."],
  ["Do I need to connect a wallet?", "Not to explore. Signing in with Ethereum (EIP-4361) is required for watchlists, alerts and saved settings. RADAR never asks for private keys or seed phrases, and signing in costs no gas."],
  ["Is there a $RADAR token?", "Not yet. A utility token on BNB Smart Chain via Flap is planned. No token address exists today — be wary of anyone claiming otherwise. Core features do not require a token."],
] as const;

export function Faq() {
  return (
    <A.Root type="single" collapsible className="mt-6 divide-y divide-border rounded-lg border border-border">
      {items.map(([q, a]) => (
        <A.Item key={q} value={q}>
          <A.Header>
            <A.Trigger className="group flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-sm font-medium">
              {q}
              <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180" />
            </A.Trigger>
          </A.Header>
          <A.Content className="px-4 pb-4 text-sm text-muted">{a}</A.Content>
        </A.Item>
      ))}
    </A.Root>
  );
}
