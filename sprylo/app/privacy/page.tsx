import type { Metadata } from "next";
import { Legal } from "@/components/legal";

export const metadata: Metadata = { title: "Privacy", description: "What Sprylo stores and why." };

export default function Privacy() {
  return <Legal title="Privacy" intro="Sprylo has no accounts and doesn't ask for your name or email. This page lists what it does store." sections={[
    ["What is stored", ["Your chats with Sprylo and with token agents, the drafts you make, the tokens you list and any reports you send.", "When you list a token, its contract address and the wallet that signed for it are stored, and shown on the token's page. Both are already public on Robinhood Chain."]],
    ["Cookies", ["One cookie ties your drafts and chats to your browser. It lasts up to a year and isn't used for ads or to follow you on other sites. If you connect a wallet, your browser also remembers that choice."]],
    ["Your IP address", ["Sprylo turns your IP address into a scrambled code and uses it to limit how many requests one visitor can make. It doesn't store the address itself in its database. The company hosting the site may keep its own short-term logs."]],
    ["Who else handles it", ["The site and its database are hosted by Fly.io in the United States.", "When live AI is on, your chat messages are sent to Anthropic so its AI can reply. Descriptions of avatars may be sent to an image service. When you connect a wallet, your wallet app and Robinhood Chain's network handle that connection.", "Sprylo doesn't sell your data."]],
    ["How long it is kept", ["You can delete a draft yourself on the Create page, and its chat goes with it. Other chats and listed tokens are kept until Sprylo removes them. Clearing your cookies disconnects you from your drafts and chats but doesn't delete them."]],
    ["Please don't share secrets", ["Don't type personal details, passwords, seed phrases or private keys into a chat."]],
    ["Changes and contact", ["This page may change, and the date above will show when. To ask about your data or have it deleted, message Sprylo's account on X."]],
  ]} />;
}
