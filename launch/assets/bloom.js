/* BLOOM shared code: nav, footer, crypto, the flower, effects */
/* ===================== EDIT THIS AT LAUNCH ===================== */
const CONFIG = {
  name:   "BLOOM",
  ticker: "$BLOOM",
  ca:     "FXu4yAdXFqoQS2WiADksoBu8uo5E7zV61jGuGd4Rpump",  // $BLOOM mint on pump.fun
  x:      "https://x.com/bloom_fun_",  // your X profile
  rpc:    "",                    // optional: your own Solana RPC URL (e.g. Helius); blank = public mainnet RPC
};
/* =============================================================== */

const $ = id => document.getElementById(id);
const pumpUrl = CONFIG.ca ? `https://pump.fun/coin/${CONFIG.ca}` : "https://pump.fun";
const PAGES = [["/coins","Coins"],["/launch","Launch"],["/how","How it works"],["/inside","Inside a bloom"],["/docs","Docs"]];
const FLOWER = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="#1d1b22" stroke="#7b4dff" stroke-width="3"/><g fill="none" stroke="#c9b8ff" stroke-width="1.8"><path id="bp" d="M20 16.2 C22.6 13.6 22.4 9.6 20 7.6 C17.6 9.6 17.4 13.6 20 16.2Z"/><use href="#bp" transform="rotate(45 20 20)"/><use href="#bp" transform="rotate(90 20 20)"/><use href="#bp" transform="rotate(135 20 20)"/><use href="#bp" transform="rotate(180 20 20)"/><use href="#bp" transform="rotate(225 20 20)"/><use href="#bp" transform="rotate(270 20 20)"/><use href="#bp" transform="rotate(315 20 20)"/><circle cx="20" cy="20" r="2.8"/></g><circle cx="20" cy="20" r="1.1" fill="#c9b8ff"/></svg>`;
const toast = m => { const t=$("toast"); t.textContent=m; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),1400); };
async function copyCA(){ if (!CONFIG.ca) return toast("CA drops at launch");
  try { await navigator.clipboard.writeText(CONFIG.ca); toast("CA copied"); } catch { toast("Copy failed"); } }

(function chrome(){
  const here = location.pathname.replace(/\.html$/,"").replace(/\/index$/,"").replace(/\/$/,"") || "/";
  document.body.insertAdjacentHTML("afterbegin", '<canvas id="bgfx"></canvas><div id="glow"></div><canvas id="petals"></canvas>');
  document.body.insertAdjacentHTML("beforeend", '<div class="toast" id="toast">Copied</div>');
  const nav = $("nav");
  nav.innerHTML =
    `<a class="brand" href="/">${FLOWER}<span>${CONFIG.name}</span></a>` +
    `<div class="links">${PAGES.map(([h,t]) => `<a href="${h}"${here === h ? ' class="on"' : ""}>${t}</a>`).join("")}</div>` +
    `<button class="pill ca" id="caPill">${CONFIG.ca ? CONFIG.ca.slice(0,4) + "…" + CONFIG.ca.slice(-4) : "CA soon"}</button>` +
    `<a class="pill" id="xLink" href="${CONFIG.x}" target="_blank" rel="noopener" aria-label="X"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.1L4.5 22H1.4l8.1-9.3L1 2h7.2l5 6.6L18.9 2zm-1.2 18h1.7L7.4 3.9H5.6L17.7 20z"/></svg></a>` +
    `<a class="pill" id="buyTop" href="${pumpUrl}" target="_blank" rel="noopener">Buy ${CONFIG.ticker}</a>` +
    `<button class="pill white" id="walletBtn">Connect wallet</button>` +
    `<button class="pill menu" id="menuBtn" aria-label="Menu">☰</button>`;
  $("menuBtn").onclick = () => nav.classList.toggle("open");
  $("caPill").onclick = copyCA;
  const foot = $("foot");
  if (foot) foot.innerHTML =
    `<div class="flinks"><a href="/">Home</a>${PAGES.map(([h,t]) => `<a href="${h}">${t}</a>`).join("")}<a href="${pumpUrl}" target="_blank" rel="noopener">pump.fun</a><a href="${CONFIG.x}" target="_blank" rel="noopener">X</a></div>` +
    `<div><b>${CONFIG.name}</b> · ${CONFIG.ticker}</div>` +
    `<p>Quantum Blooms are grown in your browser on ${CONFIG.name}net, an experimental devnet. They are not mined on, written to, or secured by the Bitcoin blockchain: the live Bitcoin tip hash (via mempool.space) is used as a timestamp anchor only. The signatures are real Lamport one-time signatures over SHA-256. ${CONFIG.ticker} is a memecoin with no intrinsic value and no expectation of financial return. It is not an investment, and nothing here is financial advice. Always check the contract address against official links.</p>`;
  document.querySelectorAll(".nm").forEach(e => e.textContent = CONFIG.name);
  document.querySelectorAll(".tkr").forEach(e => e.textContent = CONFIG.ticker);
  document.title = document.title.replace("BLOOM", CONFIG.name);
})();

/* ---------- SHA-256 (sync) ---------- */
const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const Wb = new Uint32Array(64);
function sha256(msg){
  const l = msg.length, nb = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(nb);
  m.set(msg); m[l] = 0x80; const bits = l * 8;
  m[nb-4] = bits >>> 24; m[nb-3] = bits >>> 16; m[nb-2] = bits >>> 8; m[nb-1] = bits; m[nb-5] = (l / 0x20000000) | 0;
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  for (let o=0;o<nb;o+=64){
    for (let i=0;i<16;i++) Wb[i] = (m[o+i*4]<<24)|(m[o+i*4+1]<<16)|(m[o+i*4+2]<<8)|m[o+i*4+3];
    for (let i=16;i<64;i++){ const a=Wb[i-15], b=Wb[i-2];
      Wb[i] = (((a>>>7|a<<25)^(a>>>18|a<<14)^(a>>>3)) + Wb[i-7] + ((b>>>17|b<<15)^(b>>>19|b<<13)^(b>>>10)) + Wb[i-16]) | 0; }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for (let i=0;i<64;i++){
      const t1 = (h + ((e>>>6|e<<26)^(e>>>11|e<<21)^(e>>>25|e<<7)) + ((e&f)^(~e&g)) + K[i] + Wb[i]) | 0;
      const t2 = (((a>>>2|a<<30)^(a>>>13|a<<19)^(a>>>22|a<<10)) + ((a&b)^(a&c)^(b&c))) | 0;
      h=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
    }
    h0=(h0+a)|0;h1=(h1+b)|0;h2=(h2+c)|0;h3=(h3+d)|0;h4=(h4+e)|0;h5=(h5+f)|0;h6=(h6+g)|0;h7=(h7+h)|0;
  }
  const out = new Uint8Array(32), hs=[h0,h1,h2,h3,h4,h5,h6,h7];
  for (let i=0;i<8;i++){ out[i*4]=hs[i]>>>24; out[i*4+1]=hs[i]>>>16; out[i*4+2]=hs[i]>>>8; out[i*4+3]=hs[i]; }
  return out;
}
const enc = s => new TextEncoder().encode(s);
const hex = b => Array.from(b, x => x.toString(16).padStart(2,"0")).join("");

/* ---------- Lamport one-time signatures over SHA-256 ---------- */
function lamportKeys(seed){
  const sk = [], pk = new Uint8Array(512*32), buf = new Uint8Array(34); buf.set(seed);
  for (let j=0;j<256;j++) for (let b=0;b<2;b++){ buf[32]=j; buf[33]=b; const s = sha256(buf); sk.push(s); pk.set(sha256(s), (j*2+b)*32); }
  return { sk, pk, root: sha256(pk) };
}
const bitOf = (h,j) => (h[j>>3] >> (7 - (j & 7))) & 1;
const lamportSign = (sk, h) => Array.from({length:256}, (_,j) => sk[j*2 + bitOf(h,j)]);
function checkSpoke(pk, h, sig, j){
  const off = (j*2 + bitOf(h,j))*32, exp = pk.subarray(off, off+32), got = sha256(sig[j]);
  for (let k=0;k<32;k++) if (got[k] !== exp[k]) return false; return true;
}
function lamportVerify(pk, root, h, sig){
  if (hex(sha256(pk)) !== hex(root)) return false;
  for (let j=0;j<256;j++) if (!checkSpoke(pk, h, sig, j)) return false; return true;
}

/* ---------- live Bitcoin anchor ---------- */
const BTC = { height:null, hash:null };
async function refresh(){
  try {
    const [h, hs] = await Promise.all([
      fetch("https://mempool.space/api/blocks/tip/height").then(r => r.ok ? r.text() : Promise.reject()),
      fetch("https://mempool.space/api/blocks/tip/hash").then(r => r.ok ? r.text() : Promise.reject()),
    ]);
    BTC.height = parseInt(h,10); BTC.hash = hs.trim();
    if ($("tipH")){ $("tipH").textContent = BTC.height.toLocaleString(); $("tipHash").textContent = BTC.hash.slice(0,8) + "…" + BTC.hash.slice(-6);
      $("liveDot").className = "dot live"; $("liveLbl").textContent = "anchored to Bitcoin"; }
  } catch { if ($("liveDot")){ $("liveDot").className = "dot"; $("liveLbl").textContent = "Bitcoin feed offline · unanchored"; } }
}
refresh(); setInterval(refresh, 30000);

/* ---------- seal renderer: the flower ---------- */
function sealRenderer(canvas, {spin=false} = {}){
  const ctx = canvas.getContext("2d"), W = canvas.width, C = W/2, TAU = Math.PI*2;
  const R = { disc:.455, rim:.455, txt:.418, ring:.392, p0:.118, p1:.372, q1:.27, core:.1 };
  for (const k in R) R[k] *= W;
  const LAV = "#c9b8ff", VIO = "#7b4dff", PET = 8, VEINS = 32;
  let st = { bits:null, shown:0, anchor:null, logo:null, verified:-1, focus:-1, key:null, no:0, shape:null };
  let visible = true;
  if ("IntersectionObserver" in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(canvas);

  function shapeFrom(key){
    const k = key || new Uint8Array(32).fill(90);
    return { w: .30 + (k[0]%40)/250, belly: .45 + (k[1]%30)/100, tipRound: (k[2]%3), inner: .55 + (k[3]%30)/100, innerTwist: (k[4]%2) ? .5 : .0 };
  }
  // petal path pointing up (-y), base at r0, tip at r1, in local coords
  function petal(r0, r1, w, belly){
    const p = new Path2D(), L = r1 - r0, hw = L*w, by = -(r0 + L*belly);
    p.moveTo(0, -r0);
    p.bezierCurveTo(hw*1.15, -r0 - L*.12, hw*1.05, by - L*.18, 0, -r1);
    p.bezierCurveTo(-hw*1.05, by - L*.18, -hw*1.15, -r0 - L*.12, 0, -r0);
    return p;
  }
  function arcText(text, r, rot, size, color){
    ctx.save(); ctx.fillStyle = color; ctx.font = `600 ${size}px ui-monospace,Menlo,monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const n = text.length, step = TAU/n;
    for (let i=0;i<n;i++){ const a = rot + i*step - Math.PI/2;
      ctx.save(); ctx.translate(C + Math.cos(a)*r, C + Math.sin(a)*r); ctx.rotate(a + Math.PI/2); ctx.fillText(text[i], 0, 0); ctx.restore(); }
    ctx.restore();
  }
  const ring = (r, w, col) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(C,C,r,0,TAU); ctx.stroke(); };

  function draw(now){
    requestAnimationFrame(draw);
    if (!visible) return;
    if (!st.shape) st.shape = shapeFrom(st.key);
    const S = st.shape, rot = spin ? now/40000 : 0, done = st.verified === 256;
    ctx.clearRect(0,0,W,W);

    // soft violet aura + drop shadow
    const aura = ctx.createRadialGradient(C,C,R.disc*.6,C,C,R.disc*1.12);
    aura.addColorStop(0,"rgba(123,77,255,.25)"); aura.addColorStop(1,"rgba(123,77,255,0)");
    ctx.fillStyle = aura; ctx.fillRect(0,0,W,W);
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.7)"; ctx.shadowBlur = W*.04; ctx.shadowOffsetY = W*.015;
    const disc = ctx.createRadialGradient(C - R.disc*.25, C - R.disc*.35, R.disc*.05, C, C, R.disc);
    disc.addColorStop(0,"#34313c"); disc.addColorStop(.55,"#1d1b22"); disc.addColorStop(1,"#121116");
    ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(C,C,R.disc,0,TAU); ctx.fill(); ctx.restore();

    // violet rim with gloss
    const rimG = ctx.createLinearGradient(C - R.rim, C - R.rim, C + R.rim, C + R.rim);
    rimG.addColorStop(0,"#9d7bff"); rimG.addColorStop(.5,VIO); rimG.addColorStop(1,"#4a22c9");
    ring(R.rim, W*.022, rimG);
    ring(R.rim - W*.013, W/500, "rgba(255,255,255,.12)");
    // glossy highlight
    const gl = ctx.createLinearGradient(0, C - R.disc, 0, C);
    gl.addColorStop(0,"rgba(255,255,255,.07)"); gl.addColorStop(1,"rgba(255,255,255,0)");
    ctx.fillStyle = gl; ctx.beginPath(); ctx.ellipse(C, C - R.disc*.42, R.disc*.78, R.disc*.46, 0, 0, TAU); ctx.fill();

    // engraved Bitcoin anchor ring
    arcText((st.anchor ? `BTC ${st.anchor} ✦ ` : "UNANCHORED ✦ ".repeat(6)).toUpperCase(), R.txt, -rot*.6, W/58, "rgba(201,184,255,.55)");
    ring(R.ring, W/600, "rgba(201,184,255,.25)");

    ctx.save(); ctx.translate(C,C); ctx.rotate(rot);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    // inner (back) petals, offset half a step
    const back = petal(R.p0*.9, R.p0 + (R.p1 - R.p0)*S.inner, S.w*1.1, S.belly);
    for (let k=0;k<PET;k++){ ctx.save(); ctx.rotate((k + .5)/PET*TAU + S.innerTwist*.0);
      ctx.fillStyle = "rgba(123,77,255,.10)"; ctx.fill(back);
      ctx.strokeStyle = "rgba(201,184,255,.35)"; ctx.lineWidth = W/360; ctx.stroke(back); ctx.restore(); }

    // main petals with signature veins
    const front = petal(R.p0, R.p1, S.w, S.belly), L = R.p1 - R.p0;
    for (let k=0;k<PET;k++){
      ctx.save(); ctx.rotate(k/PET*TAU);
      const pf = ctx.createLinearGradient(0, -R.p0, 0, -R.p1);
      pf.addColorStop(0,"rgba(123,77,255,.32)"); pf.addColorStop(1,"rgba(123,77,255,.06)");
      ctx.fillStyle = pf; ctx.fill(front);
      ctx.save(); ctx.clip(front);
      for (let v=0; v<VEINS; v++){
        const j = k*VEINS + v, u = (v/(VEINS-1))*2 - 1;          // -1..1 across the petal
        const ang = u * Math.atan(S.w*1.05) * .95;
        let len = L*.16, col = "rgba(201,184,255,.12)", lw = W/700;
        if (st.bits && j < st.shown){
          const b = st.bits[j], reach = L * (1.02 - .55*u*u);
          len = b ? reach : reach*.42;
          col = b ? "rgba(214,201,255,.95)" : "rgba(160,130,255,.6)";
          lw = b ? W/520 : W/700;
          if (st.verified > j) col = b ? (done ? "#e7deff" : "#bff5d4") : (done ? "rgba(170,140,255,.75)" : "rgba(61,220,132,.6)");
        }
        if (j === st.focus){ col = "#fff"; lw = W/220; }
        ctx.strokeStyle = col; ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(0, -R.p0);
        ctx.lineTo(Math.sin(ang)*len, -R.p0 - Math.cos(ang)*len); ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = LAV; ctx.lineWidth = W/150; ctx.stroke(front);
      ctx.restore();
    }
    ctx.restore();

    // centre: the flower's eye (outer ring, inner ring, solid pupil)
    const eye = done ? "#3ddc84" : LAV;
    ctx.fillStyle = "#16141b"; ctx.beginPath(); ctx.arc(C,C,R.core,0,TAU); ctx.fill();
    ring(R.core, W/120, eye);
    ring(R.core*.55, W/150, eye);
    ctx.fillStyle = eye; ctx.beginPath(); ctx.arc(C,C,R.core*.26,0,TAU); ctx.fill();
    for (let d=0; d<24; d++){ const a = d/24*TAU + rot*2, rr = R.core + W*.018;
      ctx.fillStyle = "rgba(201,184,255,.7)"; ctx.beginPath(); ctx.arc(C + Math.cos(a)*rr, C + Math.sin(a)*rr, W/360, 0, TAU); ctx.fill(); }

    if (done){
      const bx = C, by = C + R.ring - W*.008, bw = W*.19, bh = W*.046;
      ctx.fillStyle = "#16141b"; ctx.strokeStyle = "#3ddc84"; ctx.lineWidth = W/400;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx-bw/2, by-bh/2, bw, bh, bh/2) : ctx.rect(bx-bw/2, by-bh/2, bw, bh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#3ddc84"; ctx.font = `700 ${W/50}px ui-monospace,Menlo,monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(`✓ BLOOM NO.${String(st.no).padStart(4,"0")}`, bx, by + 1);
    }
  }
  requestAnimationFrame(draw);
  return {
    set(p){ if ("key" in p) p.shape = null; Object.assign(st, p); },
    hit(px, py){ // canvas coords -> signature bit (vein) index, or -1
      const dx = px - C, dy = py - C, r = Math.hypot(dx,dy);
      if (r < R.p0 || r > R.p1) return -1;
      let a = Math.atan2(dy,dx) + Math.PI/2; a = (a + 4*Math.PI) % TAU;
      const step = TAU/PET, k = Math.round(a/step) % PET;
      let off = a - k*step; if (off > Math.PI) off -= TAU;
      const span = Math.atan(st.shape ? st.shape.w*1.05 : .4) * .95, u = Math.max(-1, Math.min(1, off/span));
      return k*VEINS + Math.round((u + 1)/2*(VEINS-1));
    },
  };
}

/* ---------- forging ---------- */
function logoHash(img){
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"), s = Math.min(img.width, img.height);
  x.drawImage(img, (img.width-s)/2, (img.height-s)/2, s, s, 0, 0, 64, 64);
  return sha256(new Uint8Array(x.getImageData(0,0,64,64).data.buffer));
}
async function forge(R, {mint, tk, logo, onTick, no}){
  const anchor = BTC.hash, time = Math.floor(Date.now()/1000);
  const record = `BLOOM-SEAL|${mint}|${tk}|${hex(logoHash(logo))}|${anchor || "unanchored"}|${BTC.height ?? ""}|${time}`;
  const keys = lamportKeys(sha256(enc(record + "|key")));      // fresh one-time key per seal
  const msg = sha256(enc(record + "|" + hex(keys.root)));
  const sig = lamportSign(keys.sk, msg);
  const bits = Array.from({length:256}, (_,j) => bitOf(msg,j));
  R.set({ bits, shown:0, verified:-1, focus:-1, anchor, logo, key: keys.root, no: no ?? 0 });
  for (let j=1;j<=256;j++){ R.set({ shown:j }); onTick && onTick("forge", j); if (j % 6 === 0) await new Promise(r => setTimeout(r, 16)); }
  for (let j=1;j<=256;j++){ if (!checkSpoke(keys.pk, msg, sig, j-1)) throw new Error("vein " + (j-1) + " failed");
    R.set({ verified:j }); onTick && onTick("verify", j); if (j % 16 === 0) await new Promise(r => setTimeout(r, 16)); }
  const ok = lamportVerify(keys.pk, keys.root, msg, sig);
  return { record, keys, msg, sig, ok, anchor, time };
}


/* ---------- shared page helpers ---------- */
const GENESIS_MINT = "BLOOMgenesis11111111111111111111111111111";
function genesisMark(){
  const mark = document.createElement("canvas"); mark.width = mark.height = 200;
  const m = mark.getContext("2d"); m.fillStyle = "#f39a3d"; m.fillRect(0,0,200,200);
  m.strokeStyle = "#140a00"; m.lineWidth = 24; m.lineCap = "square";
  m.beginPath(); m.moveTo(140,50); m.lineTo(82,50); m.arc(82,76,26,-Math.PI/2,Math.PI/2,true); m.lineTo(118,102); m.arc(118,128,26,-Math.PI/2,Math.PI/2,false); m.lineTo(56,154); m.stroke();
  return mark;
}
// endlessly re-grows the genesis bloom on a canvas
function genesisLoop(canvas, stEl, {spin=true, burst=46, pause=7000} = {}){
  const R = sealRenderer(canvas, {spin}), mark = genesisMark();
  const run = async () => {
    if (stEl){ stEl.textContent = "forging"; stEl.className = "st busy"; }
    await forge(R, { mint: GENESIS_MINT, tk: CONFIG.ticker, logo: mark });
    if (stEl){ stEl.textContent = "verified"; stEl.className = "st"; }
    burst && window.petalBurst && petalBurst(canvas, burst);
    setTimeout(run, pause);
  };
  setTimeout(run, 300);
  return R;
}
// what one vein proves, as HTML
function veinReport(job, j){
  const b = bitOf(job.msg, j), secret = job.sig[j], h = sha256(secret);
  const pkOff = (j*2 + b)*32, pkVal = job.keys.pk.subarray(pkOff, pkOff+32);
  const ok = checkSpoke(job.keys.pk, job.msg, job.sig, j);
  return `<b>petal ${(j>>5)+1}, vein ${(j&31)+1}</b> · bit <b>${b}</b> (${b ? "long vein" : "short vein"})<br>` +
    `revealed secret <b>${hex(secret)}</b><br>` +
    `SHA-256(secret) <b>${hex(h)}</b><br>` +
    `public key [${j}][${b}] <b>${hex(pkVal)}</b><br>` +
    `match: ${ok ? '<span class="ok">✓ hashes are equal, vein is valid</span>' : '<span class="bad">✗ mismatch, this vein is forged</span>'}`;
}
function canvasPoint(e){ const c = e.currentTarget, r = c.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * c.width, (e.clientY - r.top) / r.height * c.height]; }

const KEY = "bloomnet.blooms";
const loadSeals = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
function renderFeed(el, limit){
  const list = loadSeals().slice(0, limit || 30); el.innerHTML = "";
  if (!list.length){ el.innerHTML = '<p class="empty">No blooms on this device yet. <a href="/launch">Bloom your coin</a> and it shows up here.</p>'; return; }
  for (const s of list){
    const d = document.createElement("div"); d.className = "item";
    const img = document.createElement("img"); img.src = s.img; img.alt = "";
    const t = document.createElement("div"); t.className = "t"; t.textContent = s.tk;
    const sp = document.createElement("span"); sp.textContent = `bloom #${s.no}`; t.append(sp);
    const h = document.createElement("div"); h.className = "h";
    const line = (k,v) => { const r = document.createElement("div"); r.append(k + " "); const b = document.createElement("b"); b.textContent = v; r.append(b); h.append(r); };
    line("key", s.key.slice(0,24) + "…");
    line("anchor", s.anchor ? `BTC #${s.btcHeight} ${s.anchor.slice(0,6)}…${s.anchor.slice(-6)}` : "unanchored");
    line("mint", s.mint.slice(0,6) + "…" + s.mint.slice(-6));
    d.append(img, t, h); el.append(d);
  }
}

/* ---------- background: drifting hash glyphs ---------- */
(function bg(){
  const c = $("bgfx"), x = c.getContext("2d"); let w, h, cols, drops; const S = 22, CH = "0123456789abcdef";
  function size(){ w = c.width = innerWidth; h = c.height = innerHeight; cols = Math.ceil(w/S); drops = Array.from({length:cols}, () => Math.random()*h/S); }
  size(); addEventListener("resize", size);
  let last = 0;
  (function tick(now){
    if (now - last > 90){ last = now;
      x.fillStyle = "rgba(0,0,0,.18)"; x.fillRect(0,0,w,h);
      x.font = "13px ui-monospace,Menlo,monospace";
      for (let i=0;i<cols;i++){ if (Math.random() > .35) continue;
        x.fillStyle = Math.random() < .12 ? "rgba(139,92,255,.4)" : "rgba(255,255,255,.07)";
        x.fillText(CH[(Math.random()*16)|0], i*S, drops[i]*S);
        drops[i] = drops[i]*S > h && Math.random() > .97 ? 0 : drops[i] + 1; }
    }
    requestAnimationFrame(tick);
  })(0);
})();

/* ---------- effects: drifting petals, bursts, cursor glow, scroll reveal ---------- */
(function fx(){
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // scroll reveal
  const targets = document.querySelectorAll("section h2, section .sub, section .kick, .card, .forge > .box, .feed");
  targets.forEach(el => el.classList.add("reveal"));
  if ("IntersectionObserver" in window && !reduce){
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting){ e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold:.12 });
    targets.forEach(el => io.observe(el));
  } else targets.forEach(el => el.classList.add("in"));

  // cursor glow (pointer devices only)
  const glow = document.getElementById("glow");
  if (matchMedia("(pointer:fine)").matches && !reduce){
    let gx = innerWidth/2, gy = innerHeight/2, tx = gx, ty = gy;
    addEventListener("pointermove", e => { tx = e.clientX; ty = e.clientY; glow.style.opacity = 1; });
    (function follow(){ gx += (tx-gx)*.12; gy += (ty-gy)*.12; glow.style.transform = `translate(${gx-260}px,${gy-260}px)`; requestAnimationFrame(follow); })();
  }

  // petals
  const c = document.getElementById("petals"), x = c.getContext("2d");
  let w, h, dpr = Math.min(devicePixelRatio || 1, 2);
  const size = () => { w = innerWidth; h = innerHeight; c.width = w*dpr; c.height = h*dpr; x.setTransform(dpr,0,0,dpr,0,0); };
  size(); addEventListener("resize", size);
  const P = [];
  const mk = (px, py, burst) => {
    const a = Math.random()*Math.PI*2, sp = burst ? 2 + Math.random()*6 : 0;
    return { x:px, y:py, vx: burst ? Math.cos(a)*sp : (Math.random()-.5)*.4, vy: burst ? Math.sin(a)*sp - 2 : .35 + Math.random()*.6,
      r: 5 + Math.random()*8, rot: Math.random()*6.28, vr: (Math.random()-.5)*.06, sway: Math.random()*6.28,
      life: burst ? 1 : 2, fade: burst ? .006 + Math.random()*.006 : 0, hue: Math.random() < .2 ? "231,222,255" : (Math.random() < .5 ? "201,184,255" : "123,77,255") };
  };
  if (!reduce) for (let i=0;i<14;i++) P.push(Object.assign(mk(Math.random()*innerWidth, Math.random()*innerHeight, false)));
  window.petalBurst = (el, n) => {
    if (reduce) return;
    const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
    for (let i=0;i<n;i++) P.push(mk(r.left + r.width/2, r.top + r.height/2, true));
  };
  function petal(p, alpha){
    x.save(); x.translate(p.x, p.y); x.rotate(p.rot); x.globalAlpha = alpha;
    x.fillStyle = `rgba(${p.hue},.28)`; x.strokeStyle = `rgba(${p.hue},.9)`; x.lineWidth = 1.2;
    x.beginPath(); x.moveTo(0,-p.r); x.bezierCurveTo(p.r*.75,-p.r*.4,p.r*.55,p.r*.6,0,p.r); x.bezierCurveTo(-p.r*.55,p.r*.6,-p.r*.75,-p.r*.4,0,-p.r);
    x.fill(); x.stroke(); x.restore();
  }
  (function tick(){
    x.clearRect(0,0,w,h);
    for (let i=P.length-1;i>=0;i--){
      const p = P[i];
      p.sway += .02; p.x += p.vx + Math.sin(p.sway)*.35; p.y += p.vy; p.rot += p.vr;
      if (p.fade){ p.vx *= .985; p.vy = p.vy*.985 + .06; p.life -= p.fade; if (p.life <= 0){ P.splice(i,1); continue; } }
      else if (p.y > h + 20){ p.y = -20; p.x = Math.random()*w; }
      petal(p, p.fade ? Math.min(1, p.life*1.4) : .55);
    }
    requestAnimationFrame(tick);
  })();
})();
