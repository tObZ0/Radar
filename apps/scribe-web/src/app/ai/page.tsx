import type { Metadata } from "next";
import { Page, PageHeader, Tag } from "@/components/ui";
import { Chat } from "@/components/client/chat";
import { aiSettings, llm } from "@/lib/server/providers";
import { pageAdmin } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ask Scribe" };

export default async function AiPage() {
  const [s, client, admin] = await Promise.all([aiSettings(), llm(), pageAdmin()]);
  const blocked = !s.chatEnabled ? "Chat is turned off by the operator." : s.chatRequiresAdmin && !admin ? "The operator has limited chat to signed-in operators." : null;
  return (
    <Page>
      <PageHeader
        eyebrow="Ask Scribe"
        title="Questions, answered from the chain"
        lede="Scribe looks things up with read-only tools (blocks, transactions, runes, inscriptions, notable movements), then answers with citations. It does not predict prices or give financial advice."
        actions={client ? <Tag tone="moss">{s.model} · effort {s.effort}</Tag> : <Tag tone="muted">No language model configured</Tag>}
      />
      <Chat llm={!!client} enabled={!blocked} blockedReason={blocked ?? undefined} />
    </Page>
  );
}
