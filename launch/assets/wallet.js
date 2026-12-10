/* BLOOM x pump.fun: connect a Solana wallet, create coins and trade, without leaving the site.
   Transactions are built by PumpPortal's local transaction API (0.5% fee on trades / the dev buy),
   signed in the visitor's own wallet, and sent to Solana from the browser. Keys never touch our server. */

const RPC = CONFIG.rpc || "https://api.mainnet-beta.solana.com";
const PORTAL = "https://pumpportal.fun/api/trade-local";
const WALLET = { provider: null, pubkey: null };

function walletProvider(){
  return window.phantom?.solana || window.solflare || window.backpack?.solana || window.backpack || window.solana || null;
}
let web3Ready;
function web3(){
  return web3Ready ||= new Promise((ok, err) => {
    if (window.solanaWeb3) return ok(window.solanaWeb3);
    const s = document.createElement("script"); s.src = "/assets/solana.js";
    s.onload = () => ok(window.solanaWeb3); s.onerror = () => { web3Ready = null; err(new Error("Couldn't load the Solana library. Refresh and try again.")); };
    document.head.append(s);
  });
}
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

async function connectWallet(){
  if (WALLET.pubkey) return WALLET.pubkey;
  const p = walletProvider();
  if (!p){
    if (isMobile()){ // open this page inside Phantom's in-app browser
      location.href = "https://phantom.app/ul/browse/" + encodeURIComponent(location.href) + "?ref=" + encodeURIComponent(location.origin);
      throw new Error("Opening Phantom…");
    }
    throw new Error("No Solana wallet found. Install Phantom, Solflare or Backpack, then refresh.");
  }
  const r = await p.connect();
  WALLET.provider = p; WALLET.pubkey = (r?.publicKey || p.publicKey).toString();
  p.on?.("accountChanged", pk => { WALLET.pubkey = pk ? pk.toString() : null; paintWallet(); });
  paintWallet(); return WALLET.pubkey;
}
async function disconnectWallet(){ try { await WALLET.provider?.disconnect(); } catch {} WALLET.pubkey = null; paintWallet(); }
function paintWallet(){
  const b = $("walletBtn"); if (!b) return;
  b.textContent = WALLET.pubkey ? WALLET.pubkey.slice(0,4) + "…" + WALLET.pubkey.slice(-4) : "Connect wallet";
  document.dispatchEvent(new CustomEvent("bloom:wallet", { detail: WALLET.pubkey }));
}

async function solBalance(){
  const { Connection, PublicKey } = await web3();
  return (await new Connection(RPC, "confirmed").getBalance(new PublicKey(WALLET.pubkey))) / 1e9;
}

// Ask PumpPortal for a transaction, have the wallet sign it, add any extra signers, send, confirm.
async function portalTx(body, extraSigners = [], onStep = () => {}){
  await connectWallet();
  const { VersionedTransaction, Connection } = await web3();
  onStep("Building transaction…");
  const r = await fetch(PORTAL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, publicKey: WALLET.pubkey }) });
  if (r.status !== 200){ const t = (await r.text().catch(() => "")).slice(0, 160); throw new Error("pump.fun rejected it: " + (t || r.statusText)); }
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length < 100) throw new Error("pump.fun rejected it: " + (new TextDecoder().decode(bytes) || "no transaction returned"));
  const tx = VersionedTransaction.deserialize(bytes);
  onStep("Approve in your wallet…");
  const walletSigned = await WALLET.provider.signTransaction(tx);           // wallet signs first
  const final = VersionedTransaction.deserialize(walletSigned.serialize());   // normalise across wallet libraries
  if (extraSigners.length) final.sign(extraSigners);                          // then the new coin's mint key
  onStep("Sending to Solana…");
  const conn = new Connection(RPC, "confirmed");
  const sig = await conn.sendRawTransaction(final.serialize(), { maxRetries: 3 });
  onStep("Confirming…");
  for (let i = 0; i < 45; i++){
    const s = (await conn.getSignatureStatuses([sig])).value[0];
    if (s?.err) throw Object.assign(new Error("The transaction failed on Solana."), { sig });
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return sig;
    await new Promise(res => setTimeout(res, 1500));
  }
  throw Object.assign(new Error("Sent, but not confirmed yet. Check Solscan."), { sig });
}

// Create a pump.fun coin from this site.
async function createCoin({ name, symbol, description, twitter, telegram, website, image, devBuy }, onStep = () => {}){
  await connectWallet();
  onStep("Uploading logo and info to IPFS…");
  const up = await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, symbol, description, twitter, telegram, website, image }) });
  const uj = await up.json().catch(() => ({}));
  if (!up.ok) throw new Error(uj.error || "Upload failed.");
  const { Keypair } = await web3();
  const mint = Keypair.generate();
  const sig = await portalTx({ action: "create", tokenMetadata: { name: uj.name, symbol: uj.symbol, uri: uj.uri },
    mint: mint.publicKey.toBase58(), denominatedInSol: "true", amount: Number(devBuy) || 0,
    slippage: 10, priorityFee: 0.0005, pool: "pump" }, [mint], onStep);
  return { mint: mint.publicKey.toBase58(), sig, image: uj.image, uri: uj.uri };
}

// Buy (amount in SOL) or sell (amount as a % string like "50%") any pump.fun coin.
const tradeCoin = (action, mint, amount, onStep) => portalTx({ action, mint,
  denominatedInSol: action === "buy" ? "true" : "false", amount, slippage: 15, priorityFee: 0.0003, pool: "auto" }, [], onStep);

/* ---------- trade modal (Buy $BLOOM, on any page) ---------- */
function openTrade(mint = CONFIG.ca, ticker = CONFIG.ticker){
  if (!mint) return toast("CA drops at launch");
  let m = $("tradeModal");
  if (!m){
    document.body.insertAdjacentHTML("beforeend", `
    <div class="modal" id="tradeModal" role="dialog" aria-modal="true"><div class="sheet box">
      <button class="x" id="tmClose" aria-label="Close">×</button>
      <div class="kick">Trade on pump.fun · without leaving <span class="nm"></span></div>
      <h2 style="margin:6px 0 2px" id="tmTitle"></h2>
      <div class="facts mono" id="tmMint"></div>
      <div class="tabs"><button class="on" data-a="buy">Buy</button><button data-a="sell">Sell</button></div>
      <label for="tmAmt" id="tmLbl">Amount (SOL)</label>
      <input type="text" id="tmAmt" inputmode="decimal" value="0.1" autocomplete="off">
      <div class="quick" id="tmQuick"></div>
      <div class="err" id="tmErr"></div>
      <button class="btn primary" id="tmGo">Connect wallet</button>
      <div class="facts mono" id="tmSt">Trades are built by PumpPortal (0.5% fee) and signed in your own wallet.</div>
    </div></div>`);
    m = $("tradeModal");
    m.onclick = e => { if (e.target === m || e.target.id === "tmClose") m.classList.remove("open"); };
    m.querySelectorAll(".tabs button").forEach(b => b.onclick = () => { m.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b)); setSide(b.dataset.a); });
    const setGo = () => $("tmGo").textContent = WALLET.pubkey ? (m.dataset.side === "buy" ? "Buy" : "Sell") : "Connect wallet";
    document.addEventListener("bloom:wallet", setGo);
    function setSide(a){
      m.dataset.side = a; $("tmLbl").textContent = a === "buy" ? "Amount (SOL)" : "Amount (% of your tokens)";
      $("tmAmt").value = a === "buy" ? "0.1" : "100%";
      $("tmQuick").innerHTML = (a === "buy" ? ["0.1","0.5","1","2"] : ["25%","50%","100%"]).map(v => `<button>${v}${a === "buy" ? " SOL" : ""}</button>`).join("");
      $("tmQuick").querySelectorAll("button").forEach(b => b.onclick = () => $("tmAmt").value = b.textContent.replace(" SOL",""));
      setGo();
    }
    m.setSide = setSide;
    $("tmGo").onclick = async () => {
      $("tmErr").textContent = "";
      try {
        if (!WALLET.pubkey) { await connectWallet(); return; }
        const side = m.dataset.side, raw = $("tmAmt").value.trim();
        let amount;
        if (side === "buy"){ amount = parseFloat(raw); if (!(amount > 0)) throw new Error("Enter an amount of SOL."); }
        else { amount = /%$/.test(raw) ? raw : raw + "%"; if (!(parseFloat(amount) > 0 && parseFloat(amount) <= 100)) throw new Error("Enter a percentage from 1 to 100."); }
        $("tmGo").disabled = true;
        const sig = await tradeCoin(side, m.dataset.mint, amount, t => $("tmSt").textContent = t);
        $("tmSt").innerHTML = `<span class="ok">✓ ${side === "buy" ? "Bought" : "Sold"}.</span> <a href="https://solscan.io/tx/${sig}" target="_blank" rel="noopener">View on Solscan</a>`;
        window.petalBurst && petalBurst($("tmGo"), 40);
      } catch (e) {
        $("tmErr").textContent = e.message;
        if (e.sig) $("tmSt").innerHTML = `<a href="https://solscan.io/tx/${e.sig}" target="_blank" rel="noopener">Check on Solscan</a>`;
      }
      $("tmGo").disabled = false;
    };
  }
  m.dataset.mint = mint;
  m.querySelector(".nm").textContent = CONFIG.name;
  $("tmTitle").textContent = (ticker.startsWith("$") ? "" : "$") + ticker;
  $("tmMint").innerHTML = `CA <b>${mint}</b> · <a href="https://pump.fun/coin/${mint}" target="_blank" rel="noopener">chart</a>`;
  m.setSide("buy"); m.classList.add("open");
}

/* ---------- wire up the nav ---------- */
(function(){
  const wb = $("walletBtn");
  if (wb) wb.onclick = async () => {
    if (WALLET.pubkey){ if (confirm("Disconnect " + WALLET.pubkey.slice(0,4) + "…" + WALLET.pubkey.slice(-4) + "?")) disconnectWallet(); return; }
    try { await connectWallet(); } catch (e) { toast(e.message); }
  };
  const buy = $("buyTop");
  if (buy && CONFIG.ca) buy.onclick = e => { e.preventDefault(); openTrade(); };
  // reconnect silently if the wallet already trusts this site
  const p = walletProvider();
  p?.connect?.({ onlyIfTrusted: true }).then(r => { WALLET.provider = p; WALLET.pubkey = (r?.publicKey || p.publicKey)?.toString() || null; paintWallet(); }).catch(() => {});
})();
