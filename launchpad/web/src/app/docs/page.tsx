import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DeploymentTable } from "./deployment-table";

export const metadata: Metadata = { title: "Protocol documentation" };

const TOC = [
  ["overview", "Overview"],
  ["flow", "Launch flow"],
  ["contracts", "Contracts"],
  ["crypto", "Cryptography"],
  ["bond", "Developer bond"],
  ["threat-model", "Threat model"],
  ["vectors", "Deanonymization vectors"],
  ["trust", "Trusted components"],
  ["elysium", "Elysium integration"],
  ["deployment", "Deployment"],
] as const;

export default function DocsPage() {
  return (
    <div className="grid gap-10 lg:grid-cols-[200px_1fr]">
      <aside className="hidden lg:block">
        <nav className="sticky top-24 space-y-1 text-[13px]">
          {TOC.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="block rounded-md px-2 py-1.5 text-fg-muted hover:bg-white/[0.03] hover:text-fg">
              {label}
            </a>
          ))}
        </nav>
      </aside>
      <article className="min-w-0 max-w-3xl">
        <div className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-violet-400">Protocol documentation</div>
        <h1 className="text-[32px] font-semibold tracking-[-0.02em] text-fg">How private launches work</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-fg-muted">
          This page describes exactly what the protocol does, what it hides, and what it doesn&apos;t. Where privacy depends on your behaviour, it says so.
        </p>

        <Section id="overview" title="Overview">
          <P>
            A developer funds a launch from a <b>shielded pool</b> and deploys it through a <b>relayer</b>, so the primary wallet never appears as the deployer
            or the payer. The launch commits a <b>bond</b> and its liquidity to a contract that can actually enforce the lock, because it holds the collateral.
          </P>
          <P>Three identities are deliberately separate:</P>
          <UL
            items={[
              <><b>Funding wallet</b>: deposits a fixed-size note into the pool. Public, but only linked to &quot;a deposit&quot;.</>,
              <><b>Launch identity</b>: a signing-only key that authorizes launches. It never transacts and never holds gas. It is the persistent pseudonym buyers see.</>,
              <><b>Payout address</b>: receives the bond, LP and dev allocation after unlock. The app generates a fresh one per launch by default.</>,
            ]}
          />
        </Section>

        <Section id="flow" title="Launch flow">
          <OL
            items={[
              "Deposit: the browser creates a Semaphore v4 identity (the note). The funding wallet calls ShieldedPool.deposit(commitment) with exactly the pool's denomination.",
              "Wait: other deposits land after yours and time passes. The app shows how many deposits followed yours and warns below configurable thresholds.",
              "Configure: name, symbol, supply, dev allocation (≤10%), bond (≥10% of note), lock (7–365 days), payout address.",
              "Authorize: the launch identity signs an EIP-712 Launch message covering every parameter, the pool, the relayer, the relayer fee and a deadline.",
              "Prove: the browser rebuilds the pool's Merkle tree from all public Deposit events and generates a Semaphore proof whose message is that same EIP-712 digest and whose scope is the pool address.",
              "Relay: the relayer re-checks everything by simulating the real contract call, checks the bound fee covers gas, and submits from its own address.",
              "Execute: the pool verifies the proof, marks the nullifier spent and sends the note to the Launchpad, which deploys the token and pair, adds liquidity, and escrows bond, LP shares and dev allocation.",
              "Resolve: after unlock anyone can release everything to the payout. Before unlock, the only exit is an identity-signed early exit that slashes the bond.",
            ]}
          />
        </Section>

        <Section id="contracts" title="Contracts">
          <UL
            items={[
              <><Code>ShieldedPool</Code>: one per denomination (1, 10 and 100 HYPE). LeanIMT of commitments, 1-hour root history window, nullifier set. Can only be spent by the Launchpad. There is no withdraw-to-address function, so it is a launch-credit pool, not a general-purpose mixer.</>,
              <><Code>Launchpad</Code>: verifies the EIP-712 identity signature and nonce, calls the pool, splits the note into bond, liquidity and fee, custodies all collateral, and handles release, early exit and compensation. No owner and no upgrade path.</>,
              <><Code>LaunchDeployer</Code>: CREATE2 factory for tokens and pairs (salt = nullifier). Callable only by the Launchpad.</>,
              <><Code>LaunchToken</Code>: OpenZeppelin ERC-20. Fixed supply minted once, no owner, no mint, no pause, no blacklist, no fee.</>,
              <><Code>LaunchPair</Code>: constant-product HYPE/token pool with a 0.30% fee and internal reserve accounting (donations can&apos;t move the price). The pair is its own LP token.</>,
            ]}
          />
          <DeploymentTable />
        </Section>

        <Section id="crypto" title="Cryptography">
          <P>No cryptography was invented for this protocol. Every primitive is an established, reviewed component:</P>
          <UL
            items={[
              <><b>Semaphore v4</b> (PSE): Groth16 membership proof with nullifier = Poseidon(hash(scope), secret) and a public message. We use the depth-20 circuit and the official artifacts from the Semaphore v4 trusted-setup ceremony, shipped as <Code>@zk-kit/semaphore-artifacts</Code>, and the matching <Code>SemaphoreVerifier</Code> contract.</>,
              <><b>LeanIMT + PoseidonT3</b> (zk-kit, poseidon-solidity): the on-chain incremental Merkle tree. On Elysium we link the canonical PoseidonT3 already deployed at <Code>0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93</Code>.</>,
              <><b>EIP-712 + ECDSA</b> (OpenZeppelin): launch identity authorizations, with per-identity nonces.</>,
              <><b>WebCrypto</b>: PBKDF2-SHA256 (600,000 iterations) and AES-256-GCM for the local vault.</>,
            ]}
          />
          <P>
            <b>Binding.</b> The proof&apos;s message is the EIP-712 digest of the full launch, so a relayer or front-runner can&apos;t change any parameter (fee, payout,
            pool or token settings) without invalidating the proof. The Launchpad only accepts transactions from the relayer named inside the digest.
          </P>
          <P>
            <b>Replay.</b> Every note has exactly one nullifier per pool, enforced on-chain. Identity signatures carry a nonce. The relayer also de-duplicates by
            nullifier before spending gas.
          </P>
        </Section>

        <Section id="bond" title="Developer bond">
          <P>The bond is enforceable because the Launchpad holds every asset that could be used to rug:</P>
          <UL
            items={[
              "The bond (HYPE, from the note).",
              "100% of the LP shares of the launch pair. No LP is ever minted to the developer during the lock.",
              "The developer allocation (≤10% of supply). It is never transferable during the lock.",
            ]}
          />
          <P>
            <b>Release</b> (after unlock, permissionless): bond, LP shares and dev allocation go to the payout address committed at launch.
          </P>
          <P>
            <b>Early exit</b> (before unlock, identity-signed): the Launchpad removes all liquidity, burns the token side and the dev allocation, returns only the
            HYPE side to the payout, and turns the entire bond into a redemption pool. Holders burn tokens to claim
            <Code>amount × bond ÷ circulating supply at slash</Code>. Unauthorized liquidity removal is impossible, not just penalized, because nobody else holds
            the LP.
          </P>
          <P>Bond amount, lock end, status and slash accounting are public on every launch page.</P>
        </Section>

        <Section id="threat-model" title="Threat model">
          <P>This is unlinkability inside an anonymity set, not anonymity. Here is what an ordinary observer of Elysium can and cannot learn:</P>
          <div className="my-5 grid gap-4 sm:grid-cols-2">
            <Box title="Can learn" tone="muted">
              <UL
                items={[
                  "Every deposit: funding wallet, pool, amount, time, commitment.",
                  "Every launch: token, parameters, bond, lock, identity, payout, relayer, time.",
                  "That some note in the pool funded the launch (nullifier revealed).",
                  "All launches by the same identity.",
                  "Where the payout sends funds after release.",
                ]}
              />
            </Box>
            <Box title="Cannot learn (from chain data alone)" tone="violet">
              <UL
                items={[
                  "Which deposit funded a launch, beyond 1-in-N for the pool's N deposits that are still unspent and were made before it.",
                  "The funding wallet of a launch.",
                  "The note secret, or anything that lets them spend or redirect it.",
                ]}
              />
            </Box>
          </div>
        </Section>

        <Section id="vectors" title="Deanonymization vectors">
          <UL
            items={[
              <><b>Timing.</b> Depositing and launching close together, or being the only deposit in a window, can link them. Wait, and let deposits accumulate after yours. The app warns under 24h and under 3 later deposits by default.</>,
              <><b>Small anonymity set.</b> A pool with few deposits gives little cover. Early on, privacy is weak by construction. The UI shows pool sizes.</>,
              <><b>Amounts.</b> Fixed denominations remove amount correlation for deposits. Bond and liquidity are public splits of the note and reveal only which pool was used.</>,
              <><b>Gas funding.</b> The identity and payout never need gas. Gas comes from the relayer and is reimbursed from the note. Funding the payout or identity from your wallet would re-link you.</>,
              <><b>Withdrawal patterns.</b> Moving released funds from the payout straight to your primary wallet links them. Treat the payout as a fresh account.</>,
              <><b>RPC metadata.</b> Your RPC provider sees your IP and your reads. The app never queries by your commitment or nullifier (it downloads whole pools), but IP correlation between your deposit and your launch session is still possible. Use your own node or a separate network path.</>,
              <><b>Relayer metadata.</b> The relayer sees the request&apos;s IP and timing. It stores no IPs or bodies, but you have to trust that, or reach it over Tor.</>,
              <><b>Identity reuse.</b> A persistent identity links all your launches to each other (by design). Rotate it for unlinkable launches.</>,
              <><b>Off-chain signals.</b> Token names, socials, websites, writing style and the times you are active can identify you regardless of on-chain privacy.</>,
              <><b>Funding wallet history.</b> If your funding wallet is publicly yours, observers know you deposited and will watch the next launches from that pool.</>,
            ]}
          />
        </Section>

        <Section id="trust" title="Trusted components">
          <UL
            items={[
              <><b>Semaphore v4 trusted setup</b>: soundness relies on at least one honest ceremony participant. A broken setup could allow forged spends (theft from the pool). It would not deanonymize users.</>,
              <><b>Contracts</b>: unaudited code written for this project, built on audited libraries. Get an independent audit before mainnet use with real value.</>,
              <><b>Relayer</b>: cannot steal or redirect funds (everything is bound by the proof and signature) and cannot forge launches. It can refuse service, log metadata, or delay. Anyone can run one, and users pick any relayer.</>,
              <><b>RPC provider</b>: sees metadata, and could serve false data. The relayer and contract re-verify everything, so false data causes failed transactions, not loss.</>,
              <><b>This web app and your browser</b>: hold your secrets in memory. A malicious build could exfiltrate notes. Self-host or verify the build for high-value use.</>,
              <><b>Elysium sequencer</b>: an Arbitrum Nitro sequencer orders transactions. It sees transactions before inclusion and could censor them.</>,
            ]}
          />
        </Section>

        <Section id="elysium" title="Elysium integration">
          <UL
            items={[
              "Chain ID 99901 (0x1863d), gas token HYPE, Arbitrum Nitro stack (web3_clientVersion: nitro) settling to HyperEVM. Verified by live RPC calls on 2026-12-01.",
              "RPC: https://rpc.elysium.kinetiq.xyz (Kinetiq). Other providers (QuickNode, Alchemy, Chainstack, dRPC) also list Elysium. Configure NEXT_PUBLIC_RPC_URL.",
              "Canonical contracts with code on Elysium (verified via eth_getCode): Multicall3, the CREATE2 deployer, Permit2, PoseidonT3, the ERC-5564 announcer (0x55649E01…5564) and the ERC-6538 registry (0x6538E6bf…6538).",
              "Semaphore is not deployed on Elysium, so this protocol deploys its own SemaphoreVerifier.",
              "No official mainnet block explorer URL could be verified, so explorer links appear only when NEXT_PUBLIC_EXPLORER_URL is set.",
              "ERC-5564/6538 stealth addresses hide recipients, not senders or funding sources, so they can't replace the shielded pool. They are a candidate for payout addresses in a future version.",
            ]}
          />
        </Section>

        <Section id="deployment" title="Deployment">
          <P>Deploy with Foundry, linking the canonical PoseidonT3:</P>
          <pre className="my-4 overflow-x-auto rounded-xl border border-line bg-ink-950 p-4 font-mono text-[12px] leading-relaxed text-fg-muted">
{`cd contracts
forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz \\
  --broadcast --private-key $DEPLOYER_KEY \\
  --libraries poseidon-solidity/PoseidonT3.sol:PoseidonT3:0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93`}
          </pre>
          <P>The script writes <Code>contracts/deployments/99901.json</Code>. Pass its contents to the web app as NEXT_PUBLIC_DEPLOYMENT and to the relayer as DEPLOYMENT_FILE.</P>
        </Section>
      </article>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line pt-10 mt-10">
      <h2 className="mb-4 text-[21px] font-semibold tracking-[-0.015em] text-fg">{title}</h2>
      {children}
    </section>
  );
}
function P({ children }: { children: ReactNode }) {
  return <p className="my-3 text-[14.5px] leading-[1.7] text-fg-muted [&_b]:font-medium [&_b]:text-fg">{children}</p>;
}
function UL({ items }: { items: ReactNode[] }) {
  return (
    <ul className="my-3 space-y-2.5 text-[14px] leading-[1.65] text-fg-muted [&_b]:font-medium [&_b]:text-fg">
      {items.map((x, i) => (
        <li key={i} className="flex gap-3"><span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-violet-400/70" /><span>{x}</span></li>
      ))}
    </ul>
  );
}
function OL({ items }: { items: string[] }) {
  return (
    <ol className="my-3 space-y-3 text-[14px] leading-[1.65] text-fg-muted">
      {items.map((x, i) => (
        <li key={i} className="flex gap-3"><span className="w-5 shrink-0 font-mono text-[12px] leading-[1.65rem] text-violet-400">{String(i + 1).padStart(2, "0")}</span><span>{x}</span></li>
      ))}
    </ol>
  );
}
function Code({ children }: { children: ReactNode }) {
  return <code className="mx-0.5 rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[12.5px] text-fg">{children}</code>;
}
function Box({ title, tone, children }: { title: string; tone: "muted" | "violet"; children: ReactNode }) {
  return (
    <div className={tone === "violet" ? "rounded-xl border border-violet-500/25 bg-violet-500/[0.05] p-4" : "rounded-xl border border-line bg-ink-850 p-4"}>
      <div className="text-[13.5px] font-medium text-fg">{title}</div>
      {children}
    </div>
  );
}
