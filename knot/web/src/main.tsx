import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { WagmiProvider } from "wagmi";
import { WalletBar } from "./components/Wallet";
import { chain, isLocal, wagmiConfig } from "./config";
import { CreatePage } from "./pages/Create";
import { KnotPage } from "./pages/Knot";
import { KnotsPage } from "./pages/Knots";
import { SwapPage } from "./pages/Swap";
import "./layout.css";

// viem already retries failed RPC requests, so queries only try once before showing an error.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Shell() {
  return (
    <>
      <header>
        <strong>KNOT</strong>
        <nav aria-label="Main">
          <NavLink to="/knots">Knots</NavLink>
          <NavLink to="/create">Create</NavLink>
          <NavLink to="/swap">Swap</NavLink>
        </nav>
        <WalletBar />
      </header>
      {isLocal && <p className="notice">Local chain. Everything here is test data, not Ink.</p>}
      <main><Outlet /></main>
      <footer><small>Network: {chain.name} (chain id {chain.id}). The contracts have not been audited.</small></footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<Navigate to="/knots" replace />} />
              <Route path="knots" element={<KnotsPage />} />
              <Route path="knots/:address" element={<KnotPage />} />
              <Route path="create" element={<CreatePage />} />
              <Route path="swap" element={<SwapPage />} />
              <Route path="*" element={<><h1>Page not found</h1><NavLink to="/knots">Go to knots</NavLink></>} />
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
