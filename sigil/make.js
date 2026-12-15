// One place that turns environment variables into an altar, shared by the
// Node server (server.js) and the Vercel function (api/altar.js).
//
//   SIGIL_NETWORK unset       -> simulation: sim chain, sim Lightning, sample spells
//   SIGIL_NETWORK=mainnet     -> real chain data, spells bound only from confirmed
//   (or testnet4, signet)        reveal transactions, Lightning from SIGIL_LIGHTNING
//                                (paid calls switched off until one is set)
import { Altar, SimChain } from './public/lib/altar.js';
import { lightningFromEnv } from './lightning.js';
import { MempoolChain } from './chain.js';
import { holdersFromEnv, OrdIndexer } from './indexer.js';
import { ChainBinder } from './chainbind.js';
import { NETWORKS } from './reveal.js';

export async function makeOracle(env = process.env) {
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) return null;
  let Anthropic;
  try { ({ default: Anthropic } = await import('@anthropic-ai/sdk')); } catch { console.warn('oracle: @anthropic-ai/sdk not installed, oracles stay offline'); return null; }
  const client = new Anthropic();
  return async ({ system, input }) => {
    const res = await client.beta.messages.create({
      model: env.SIGIL_MODEL ?? 'claude-opus-5-5',
      max_tokens: 1024,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: input || 'Speak.' }],
    });
    if (res.stop_reason === 'refusal') return 'The oracle declines to answer that.';
    return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  };
}

export async function makeAltar({ env = process.env, rootKey, store }) {
  const network = env.SIGIL_NETWORK && env.SIGIL_NETWORK !== 'sim' ? env.SIGIL_NETWORK : null;
  if (network && (!NETWORKS[network] || network === 'regtest')) throw new Error(`SIGIL_NETWORK must be mainnet, testnet4, signet or sim (got "${network}")`);
  const api = env.MEMPOOL_API ?? (network ? NETWORKS[network].api : NETWORKS.mainnet.api);
  const lightning = lightningFromEnv(env, network ? 'none' : 'sim');
  const sim = !network && lightning.simulated;
  const chain = network || (env.SIGIL_CHAIN ?? (sim ? 'sim' : 'mempool')) === 'mempool'
    ? await new MempoolChain({ url: api }).refresh()
    : new SimChain();
  const holders = holdersFromEnv(env);
  const binder = network ? new ChainBinder({ network, api, ord: env.ORD_URL ? new OrdIndexer({ url: env.ORD_URL }) : null }) : null;
  const altar = new Altar({
    rootKey, lightning, chain, sim, store, binder, network,
    adminToken: env.SIGIL_ADMIN_TOKEN || null,
    oracle: await makeOracle(env),
    ...(holders ? { holders } : network ? { holders: null } : {}),
  });
  return { altar, lightning, chain, sim, network };
}
