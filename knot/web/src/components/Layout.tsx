import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { chain, isLocal } from "../config";
import mark from "../assets/knot-mark.svg";
import { WalletBar } from "./Wallet";

const Logo = () => <><img src={mark} alt="" width="53" height="36" />KNOT</>;

export function Layout() {
  const { pathname, hash } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <div className="wrap top-in">
          <Link to="/" className="name"><Logo /></Link>
          <button type="button" className="menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
          <nav id="nav" aria-label="Main" className={open ? "open" : ""}>
            <NavLink to="/knots">Knots</NavLink>
            <NavLink to="/swap">Swap</NavLink>
            <NavLink to="/create">Create</NavLink>
            <NavLink to="/positions">My liquidity</NavLink>
            <NavLink to="/how-it-works">How it works</NavLink>
          </nav>
          <WalletBar />
        </div>
      </header>
      {isLocal && <p className="local">Local chain. Everything here is test data, not Ink.</p>}
      <main id="main"><Outlet /></main>
      <footer>
        <div className="wrap footer-in">
          <div><span className="name"><Logo /></span><p>Two pools, tied together by a Uniswap v4 hook on Ink.</p></div>
          <nav aria-label="App"><strong>App</strong><Link to="/knots">Knots</Link><Link to="/swap">Swap</Link><Link to="/create">Create</Link><Link to="/positions">My liquidity</Link></nav>
          <nav aria-label="Learn"><strong>Learn</strong><Link to="/how-it-works">How it works</Link><Link to="/faq">Questions and risks</Link><Link to="/contracts">Contracts</Link></nav>
        </div>
        <p className="wrap"><small>Network: {chain.name} (chain id {chain.id}). The contracts have not been audited.</small></p>
      </footer>
    </>
  );
}
