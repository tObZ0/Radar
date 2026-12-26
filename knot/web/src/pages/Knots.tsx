import { Link } from "react-router-dom";
import { Empty, ErrorNote, Loading, NotDeployed, useIsLive } from "../components/common";
import { KnotCard } from "../components/KnotCard";
import { PageHead } from "../components/Visuals";
import { useKnots } from "../hooks/data";

function KnotList() {
  const q = useKnots();
  if (q.isPending) return <Loading what="knots" />;
  if (q.error && !q.data) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const knots = q.data.pages.flatMap((p) => p.knots);
  if (!knots.length) return <Empty><p><strong>No knots yet.</strong></p><p>Pick two tokens and a fee share to tie the first.</p><p><Link className="button" to="/create">Create the first one</Link></p></Empty>;
  return (
    <>
      {q.error && <ErrorNote error={q.error} retry={() => q.refetch()} />}
      <p>{q.data.pages[0].count.toString()} live, newest first</p>
      <div className="cards">{knots.map((k) => <KnotCard key={k.knot} knot={k} />)}</div>
      {q.hasNextPage && <p><button type="button" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Show more</button></p>}
    </>
  );
}

export function KnotsPage() {
  const live = useIsLive();
  return (
    <div className="wrap page">
      <PageHead title="Knots" aside={live && <Link className="button" to="/create">Create a knot</Link>}>Every pair of pools tied together, and how much has moved between them.</PageHead>
      {live ? <KnotList /> : <NotDeployed />}
    </div>
  );
}
