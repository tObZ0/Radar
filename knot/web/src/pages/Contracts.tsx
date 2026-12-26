import { useQuery } from "@tanstack/react-query";
import { knotFactoryAbi } from "../abi";
import { ErrorNote, Facts, Hex, Loading, NotDeployed, useIsLive } from "../components/common";
import { PageHead } from "../components/Visuals";
import { chain, deployment } from "../config";
import { useClient } from "../hooks/data";

function Addresses() {
  const client = useClient();
  const pm = useQuery({
    queryKey: ["poolManager", chain.id],
    staleTime: Infinity,
    queryFn: () => client.readContract({ address: deployment!.factory, abi: knotFactoryAbi, functionName: "poolManager" }),
  });
  if (pm.isPending) return <Loading what="contracts" />;
  if (pm.error) return <ErrorNote error={pm.error} retry={() => pm.refetch()} />;
  return (
    <div className="card">
      <Facts rows={[
        ["Network", `${chain.name} (chain id ${chain.id})`],
        ["KnotFactory", <Hex kind="address" value={deployment!.factory} />],
        ["KnotRouter", <Hex kind="address" value={deployment!.router} />],
        ["KnotLens", <Hex kind="address" value={deployment!.lens} />],
        ["Uniswap v4 PoolManager", <Hex kind="address" value={pm.data} />],
      ]} />
    </div>
  );
}

export function ContractsPage() {
  const live = useIsLive();
  return (
    <div className="wrap page prose">
      <PageHead title="Contracts">The addresses this site reads from and sends transactions to.</PageHead>
      {live ? <Addresses /> : <NotDeployed />}
      <h2>What each one does</h2>
      <dl className="roles">
        <dt>KnotFactory</dt><dd>Checks the tokens and fee share, deploys the hook for each knot, and opens the pools.</dd>
        <dt>KnotHook</dt><dd>One per knot. Takes the fee share, buys token B and adds it to pool B.</dd>
        <dt>KnotRouter</dt><dd>Handles swaps, quotes and your own liquidity on this site. It holds no balances between transactions.</dd>
        <dt>KnotLens</dt><dd>Reads everything about a knot in one call. It cannot change anything.</dd>
      </dl>
      <p>None of these has an owner or an admin function. They have not been audited.</p>
    </div>
  );
}
