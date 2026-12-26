import "@fontsource-variable/fredoka";
import "@fontsource-variable/nunito";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { WagmiProvider } from "wagmi";
import { Layout } from "./components/Layout";
import { PageHead } from "./components/Visuals";
import { wagmiConfig } from "./config";
import { ContractsPage } from "./pages/Contracts";
import { CreatePage } from "./pages/Create";
import { FaqPage } from "./pages/Faq";
import { HomePage } from "./pages/Home";
import { HowItWorksPage } from "./pages/HowItWorks";
import { KnotPage } from "./pages/Knot";
import { KnotsPage } from "./pages/Knots";
import { PositionsPage } from "./pages/Positions";
import { SwapPage } from "./pages/Swap";
import "./styles.css";

// viem already retries failed RPC requests, so queries only try once before showing an error.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const NotFound = () => (
  <div className="wrap page"><PageHead title="Page not found">There is nothing at this address.</PageHead><Link className="button" to="/">Go to the home page</Link></div>
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="knots" element={<KnotsPage />} />
              <Route path="knots/:address" element={<KnotPage />} />
              <Route path="create" element={<CreatePage />} />
              <Route path="swap" element={<SwapPage />} />
              <Route path="positions" element={<PositionsPage />} />
              <Route path="how-it-works" element={<HowItWorksPage />} />
              <Route path="faq" element={<FaqPage />} />
              <Route path="contracts" element={<ContractsPage />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
