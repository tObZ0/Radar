import type { Metadata } from "next";
import { Legal } from "@/components/legal";

export const metadata: Metadata = { title: "Terms", description: "The rules for using Sprylo." };

export default function Terms() {
  return <Legal title="Terms" intro="By using Sprylo, you agree to these rules. If you don't agree with them, please don't use the site." sections={[
    ["What Sprylo does", ["Sprylo helps you design a token: its name, ticker, story, pixel avatar and chat agent. It also hosts a page where people can talk to that agent.", "Sprylo doesn't launch, sell or trade tokens, and never holds your funds. Launches happen on Pons, a separate service with its own terms and fees."]],
    ["No financial advice", ["Nothing on Sprylo is financial, legal or tax advice. That includes everything an agent says. Tokens can lose all of their value. Do your own research, and never spend what you can't afford to lose.", "A token being listed or featured here is not an endorsement. Sprylo checks that the lister controls the wallet recorded as the token's creator. It doesn't review the project."]],
    ["Agents are AI", ["Agents are characters played by software. They can be wrong. They will never need your seed phrase, private key or password, so never share those with anyone."]],
    ["What you can't do", ["Don't use Sprylo to pretend to be a real person, company or token, to promise profits, to mislead people, or to post anything illegal, hateful or sexual. Don't attack the site or try to get around its limits."]],
    ["Your designs", ["You are responsible for the tokens you design and launch, including following the laws where you live and having the right to use the names and ideas you enter. By listing a token, you allow Sprylo to show its name, story, avatar and agent on the site and when it is shared."]],
    ["Removals", ["Sprylo can hide any token or limit access at any time, for example after a report. Hiding a token here doesn't remove it from the blockchain or from Pons."]],
    ["No guarantees", ["Sprylo is provided as it is. It may change, make mistakes or be unavailable. As far as the law allows, Sprylo isn't responsible for losses that come from using the site, a token or another service it links to."]],
    ["Changes and contact", ["These terms may change, and the date above will show when. For questions, message Sprylo's account on X. To report a token, use the Report link on its page."]],
  ]} />;
}
