/* Pages, controls, and the main loop. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id), C = window.PUMPS_CONFIG, S = window.PumpsStore, E = window.PumpsEngine, R = window.PumpsRender, SND = window.PumpsAudio, ART = window.PumpsArt, LV = window.PumpsLevels;
  const SHELL = ["rewards", "leaderboard", "menu", "how", "levels"], PAGES = ["title", "play", "results", ...SHELL];
  const fmt = n => n.toLocaleString("en-US");
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
  const when = t => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  let page = "title", game = null, paused = false, level = Math.min(S.d.unlocked, LV.LEVELS.length) - 1, last = null, back = [];
  let view = null, acc = 0, prev = 0, clock = 0;
  const input = { jump: false, jumpPress: false, dashPress: false, fast: false, slow: false };
  const stage = LV.build("f2 u2 f8 d2 f2 g3 f2 p3 f4 p3 f4 p4 f3 g4 f4 p2 f5 p3 f40"); delete stage.finish;
  for (let i = 0; i < 5; i++) stage.coins.push({ x: 300 + i * 16, y: 108 });

  /* ---------- pages ---------- */
  const go = p => { if (location.hash === "#" + p) show(); else location.hash = p; };
  function show() {
    let p = location.hash.slice(1); if (!PAGES.includes(p)) p = "title";
    if (p === "play" && !game) { newGame(level); }
    if (p === "results" && !last) { history.replaceState(null, "", "#title"); p = "title"; }
    if (p !== page) { if (back[back.length - 1] === p) back.pop(); else back.push(page); }
    if (page === "play" && p !== "play" && game) paused = true;
    page = p; document.body.dataset.page = p; release();
    $("shell").hidden = !SHELL.includes(p);
    for (const q of PAGES) $("page-" + q).hidden = q !== p;
    for (const a of document.querySelectorAll(".side a.btn")) a.getAttribute("href") === "#" + p ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    ({ rewards, leaderboard, levels, menu, results })[p]?.();
    scrollTo(0, 0);
    if (p === "play") { document.activeElement?.blur(); pauseUI(); } else { SND.music(false); $("page-" + p).querySelector("h1[tabindex]")?.focus({ preventScroll: true }); }
  }
  function goBack() {
    let p = back.length ? back[back.length - 1] : "title";
    if (p === "play" && !game) p = "title";
    if (p === "results" && !last) p = "title";
    if (p === page) p = "title";
    go(p);
  }

  function table(heads, rows) {
    const cell = (tag, v, i) => el(tag, { className: heads[i][1] ? "n" : "", textContent: v });
    return el("table", {}, el("thead", {}, el("tr", {}, ...heads.map((h, i) => cell("th", h[0], i)))), el("tbody", {}, ...rows.map(r => el("tr", {}, ...r.map((v, i) => cell("td", v, i))))));
  }
  const empty = t => el("p", { className: "fine", textContent: t });

  function leaderboard() {
    $("board").replaceChildren(S.d.board.length ? table([["Rank"], ["Name"], ["Score", 1], ["Coins", 1]], S.d.board.map((b, i) => [i + 1, String(b.name), fmt(+b.score || 0), fmt(+b.coins || 0)])) : empty("No scores yet. Finish a run and it shows up here."));
  }
  function menu() { $("sound").textContent = S.d.sound ? "Sound on" : "Sound off"; $("sound").setAttribute("aria-pressed", S.d.sound); $("mBack").textContent = game ? "Back to run" : "Back"; }

  function levels() {
    $("levelList").replaceChildren(...LV.LEVELS.map((l, i) => {
      const open = i < S.d.unlocked, L = LV.build(l.def), c = el("canvas", { width: 160, height: 44 }), g = c.getContext("2d"), k = 160 / L.top.length;
      g.fillStyle = "#3fa2ff"; g.fillRect(0, 0, 160, 44);              // tiny map of the level
      L.top.forEach((t, x) => { if (t < 999) { g.fillStyle = t !== L.ground[x] ? "#a6e22e" : "#94572a"; g.fillRect(x * k, 30 + (t - 168) / 5, Math.ceil(k), 30); if (t === L.ground[x]) { g.fillStyle = "#4fb82a"; g.fillRect(x * k, 30 + (t - 168) / 5, Math.ceil(k), 2); } } else { g.fillStyle = "#0b2f73"; g.fillRect(x * k, 36, Math.ceil(k), 8); } });
      const best = S.d.best[i], b = el("button", { className: "btn", textContent: open ? "Run" : "Locked", disabled: !open, ariaLabel: (open ? "Run level " : "Locked: level ") + (i + 1), onclick: () => start(i) });
      return el("li", {}, c, el("h2", { textContent: `${i + 1}. ${l.name}` }), el("p", { textContent: l.note }), el("p", { className: "fine", textContent: best ? "Best score " + fmt(+best.score || 0) : open ? "Not run yet" : `Finish level ${i} first` }), b);
    }));
  }

  /* ---------- rewards ---------- */
  function msg(t, kind) { $("wMsg").textContent = t; $("wMsg").className = kind || ""; }
  function rewards(keep) {
    if (keep !== true) { msg(""); $("wallet").value = S.checkWallet(S.d.wallet) === "ok" ? S.d.wallet : ""; }
    const ready = S.claimable();
    $("wEarned").textContent = fmt(S.d.earned); $("wCoins").textContent = fmt(S.d.coins); $("wReady").textContent = fmt(ready);
    $("wClaim").textContent = ready ? `Claim ${fmt(ready)} PUMPFUN` : "Claim"; $("wClaim").disabled = !ready;
    const ca = String(C.CONTRACT_ADDRESS || "").trim(); $("ca").textContent = ca; $("ca").setAttribute("aria-label", ca || "Contract address not added yet"); $("caCopy").hidden = !ca;
    $("claims").replaceChildren(...(S.d.claims.length ? S.d.claims.map(c => el("div", { className: "claim" },
      el("b", { textContent: fmt(+c.amount || 0) + " PUMPFUN" }), el("code", { textContent: String(c.wallet) }), el("span", { className: "fine", textContent: "Saved in this browser " + when(c.at) + ". Not sent, not paid." }),
      el("div", { className: "row" }, el("button", { className: "btn small", textContent: "Copy", onclick: e => copy(e.target, `PUMPS claim #${c.id}\nWallet: ${c.wallet}\nAmount: ${c.amount} PUMPFUN\nDate: ${new Date(c.at).toISOString()}`) }), el("button", { className: "btn small", textContent: "Cancel request", onclick: () => { S.cancel(c.id); msg("Request removed. The PUMPFUN is ready to claim again.", "good"); rewards(true); } })))) : [empty("None yet.")]));
    $("runs").replaceChildren(S.d.runs.length ? table([["Level"], ["Score", 1], ["PUMPFUN", 1], ["When", 1]], S.d.runs.map(r => [`${r.level + 1}${r.cleared ? " cleared" : ""}`, fmt(+r.score || 0), fmt(+r.pumpfun || 0), when(r.at)])) : empty("No runs yet."));
  }
  async function copy(btn, text) {
    const was = btn.textContent; let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const t = el("textarea", { value: text }); document.body.append(t); t.select(); try { ok = document.execCommand("copy"); } catch (e2) { /* shown below */ } t.remove();
    }
    btn.textContent = ok ? "Copied" : "Copy failed"; setTimeout(() => { btn.textContent = was; }, 1500);
  }
  const SECRET = "That looks like a seed phrase or private key, so it was cleared and not saved. Never share it with anyone. Use your public address.";
  $("wallet").addEventListener("input", e => { if (S.checkWallet(e.target.value) === "secret") { e.target.value = ""; msg(SECRET, "bad"); } else msg(""); });
  $("claim").addEventListener("submit", e => {
    e.preventDefault(); const w = $("wallet").value.trim(), s = S.checkWallet(w);
    if (s === "empty") return msg("Enter your Solana wallet address first.", "bad");
    if (s === "secret") { $("wallet").value = ""; return msg(SECRET, "bad"); }
    if (s === "bad") return msg("That is not a valid Solana address. Check for missing or extra characters.", "bad");
    if (!S.claimable()) return;
    const c = S.claim(w);
    if (!c) return msg("This browser is blocking storage, so the request could not be saved.", "bad");
    SND.play("coin"); rewards(true); msg(`Request for ${fmt(c.amount)} PUMPFUN saved in this browser. No tokens have been sent.`, "good");
  });
  $("caCopy").onclick = e => copy(e.target, $("ca").textContent);

  /* ---------- a run ---------- */
  function newGame(i) {
    level = i; game = E.create(i, C); game.L.width = game.L.top.length * LV.T; paused = false; acc = 0;
    view = { cam: 0, trail: [], bits: [], shown: {} }; release();
    const best = S.d.best[i], total = game.L.finish - 48;
    $("hBest").style.left = Math.min(100, (best ? best.dist : 0) / total * 100) + "%"; $("hBest").hidden = !best;
    $("banner").textContent = `Level ${i + 1}: ${LV.LEVELS[i].name}`; $("banner").classList.add("on"); clearTimeout(newGame.t); newGame.t = setTimeout(() => $("banner").classList.remove("on"), 1700);
  }
  function start(i) { newGame(i); go("play"); }
  function pauseUI() { $("paused").hidden = !(paused && page === "play"); SND.music(page === "play" && !paused && !!game); }
  function pause(v) { if (page !== "play" || !game || game.state !== "run") return; paused = v; release(); pauseUI(); if (v) $("paused").querySelector("button").focus(); else document.activeElement?.blur(); }
  function release() { Object.keys(input).forEach(k => { input[k] = false; }); $("tJump").classList.remove("down"); $("tDash").classList.remove("down"); }

  function finish() {
    const g = game, pumpfun = Math.floor(g.coins * C.PUMPFUN_PER_COIN), cleared = g.state === "clear";
    const run = S.addRun({ level: g.index, score: E.score(g), coins: g.coins, pumpfun, cleared, dist: Math.round(g.best) });
    last = { ...run, cause: g.cause }; game = null; go("results");
  }
  function rank() {
    const i = S.d.board.findIndex(b => b.id === last.id);
    $("rRank").textContent = !S.working() ? "This browser is blocking storage, so this score will be lost when you close the page." : i < 0 ? "Not in this browser's top 20 this time." : `Number ${i + 1} on this browser's leaderboard.`;
  }
  function results() {
    const next = last.level + 1 < LV.LEVELS.length;
    $("rTitle").textContent = last.cleared ? "Level clear!" : "Run over";
    $("rWhy").textContent = `Level ${last.level + 1}, ${LV.LEVELS[last.level].name}. ` + (last.cleared ? "You made it to the gate." : last.cause === "fall" ? "You fell in a gap." : "You ran into a Dump.");
    $("rScore").textContent = fmt(last.score); $("rCoins").textContent = fmt(last.coins); $("rPump").textContent = fmt(last.pumpfun);
    $("rName").value = S.d.name; $("rNext").hidden = !(last.cleared && next); rank();
  }
  $("rName").addEventListener("input", e => S.rename(last.id, e.target.value.trim() || "PLAYER"));
  $("rName").addEventListener("keydown", e => { if (e.key === "Enter") e.target.blur(); });

  const act = {
    start: () => (game && page !== "title" ? (paused = false, go("play")) : start(Math.min(S.d.unlocked, LV.LEVELS.length) - 1)),
    again: () => start(page === "results" && last ? last.level : level), next: () => start(last.level + 1), resume: () => pause(false), back: goBack
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act], .btn, .links a"); if (!b || b.disabled || b.closest(".touch")) return;
    if (b.id !== "sound" && b.id !== "wClaim") SND.play("click");
    if (b.dataset.act) act[b.dataset.act]();
  });
  $("sound").onclick = () => { S.d.sound = !S.d.sound; S.save(); SND.set(S.d.sound); menu(); SND.play("coin"); };

  /* ---------- controls ---------- */
  const live = () => page === "play" && game && !paused;
  const press = k => { if (k === "jump") { if (!input.jump) input.jumpPress = true; input.jump = true; } else input.dashPress = true; };
  const KEY = { Space: "jump", ArrowUp: "jump", KeyW: "jump", ShiftLeft: "dash", ShiftRight: "dash", KeyX: "dash", ArrowRight: "fast", KeyD: "fast", ArrowLeft: "slow", KeyA: "slow" };
  addEventListener("keydown", e => {
    if (page !== "play" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "Escape" || e.code === "KeyP") { e.preventDefault(); if (!e.repeat) pause(!paused); return; }
    const k = KEY[e.code]; if (!k || !live()) return;
    if (e.target.closest?.("a, button") && e.code === "Space") e.target.blur();
    e.preventDefault(); if (e.repeat) return;
    if (k === "jump" || k === "dash") press(k); else input[k] = true;
  });
  addEventListener("keyup", e => { const k = KEY[e.code]; if (k && k !== "dash") input[k] = false; });
  const touchMode = () => document.body.classList.add("has-touch");
  if (matchMedia("(pointer: coarse)").matches) touchMode();
  addEventListener("touchstart", touchMode, { once: true, passive: true });
  function hold(node, k) {
    let id = null;
    node.addEventListener("pointerdown", e => {
      if (!live() || (node.id === "page-play" && e.target.closest(".btn, .over"))) return;
      e.preventDefault(); if (node.id !== "page-play") e.stopPropagation();
      id = e.pointerId; press(k); if (node.id !== "page-play") node.classList.add("down");
    });
    const up = e => { if (e.pointerId !== id) return; id = null; if (k === "jump") input.jump = false; node.classList.remove("down"); };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
    node.addEventListener("contextmenu", e => e.preventDefault());
  }
  hold($("tJump"), "jump"); hold($("tDash"), "dash"); hold($("page-play"), "jump");
  for (const id of ["tJump", "tDash"]) $(id).addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && live()) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) press(id === "tJump" ? "jump" : "dash"); } });
  $("tJump").addEventListener("keyup", () => { input.jump = false; });
  addEventListener("blur", () => pause(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(true); });

  /* ---------- loop ---------- */
  function burst(x, y, n, cols, up) { for (let i = 0; i < n; i++) view.bits.push({ x, y, vx: (Math.random() - .5) * 110, vy: -Math.random() * up, s: 1 + Math.random() * 2 | 0, c: cols[i % cols.length], life: .5 }); }
  function react(ev) {
    if (ev.coin) { SND.play("coin"); burst(ev.coin.x, ev.coin.y, 6, ["#fff2a0", "#ffc61a"], 90); return; }
    SND.play(ev);
    if (ev === "jump" || ev === "land") burst(game.x + 6, game.y, 5, ["#e8d3b0", "#c9a577"], 35);
    if (ev === "fall") burst(game.x + 6, 196, 16, ["#6fb4ff", "#d5ecff"], 170);
    if (ev === "hit" || ev === "fall" || ev === "clear") SND.music(false);
    if (ev === "clear") burst(game.x + 30, game.y - 60, 40, ["#ffc928", "#a6e22e", "#fff"], 160);
  }
  function tick(dt) {
    acc = Math.min(acc + dt, .1); const { W } = R.view();
    while (acc >= E.P.STEP) {
      acc -= E.P.STEP; E.step(game, input); input.jumpPress = input.dashPress = false;
      if (game.dash > 0 && (game.t * 120 | 0) % 5 === 0) view.trail.push([game.x, game.y]);
      if (view.trail.length > 5 || (game.dash <= 0 && view.trail.length && (game.t * 120 | 0) % 5 === 0)) view.trail.shift();
      const want = game.x - Math.round(W * .27);
      if (game.state === "run") view.cam += (want - view.cam) * (game.dash > 0 ? .06 : .14);
    }
    game.events.splice(0).forEach(react);
    for (const p of view.bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; p.life -= dt; } view.bits = view.bits.filter(p => p.life > 0);
    const s = view.shown, put = (k, v, f) => { if (s[k] !== v) { s[k] = v; f(v); } };
    put("score", E.score(game), v => { $("hScore").textContent = String(v).padStart(5, "0"); });
    put("coins", Math.floor(game.coins * C.PUMPFUN_PER_COIN), v => { $("hCoins").textContent = v; });
    put("fill", Math.min(100, Math.round(game.best / (game.L.finish - 48) * 250) / 2.5), v => { $("hFill").style.width = v + "%"; });
    put("wait", game.wait > 0, v => $("tDash").classList.toggle("wait", v));
    if (game.endT > (game.state === "clear" ? 1.1 : .9)) finish();
  }
  function frame(now) {
    const dt = Math.min(.1, (now - prev) / 1000 || 0); prev = now;
    if (!calm.matches || page === "play") clock += dt;
    if (live()) tick(dt);
    if (page === "play" && game) R.game(game, view, clock); else R.scene(stage, clock, page !== "title");
    requestAnimationFrame(frame);
  }

  /* ---------- boot ---------- */
  for (const c of document.querySelectorAll("[data-pic]")) {
    c.width = 42; c.height = 33; const k = c.dataset.pic, im = { walk: ART.FOE.walkL[0], fly: ART.FOE.fly[0], coin: ART.COIN[0], pipe: ART.pipe(30) }[k];
    c.setAttribute("aria-hidden", "true"); c.getContext("2d").drawImage(im, (42 - im.width) >> 1, k === "pipe" ? 5 : (33 - im.height) >> 1);
  }
  $("rate").textContent = C.PUMPFUN_PER_COIN === 1 ? "Every gold coin counts as 1 PUMPFUN toward your rewards." : `Every gold coin counts as ${C.PUMPFUN_PER_COIN} PUMPFUN toward your rewards.`;
  ART.logo($("logo")); ART.logo($("logo2"));
  SND.set(S.d.sound); R.init($("screen"));
  addEventListener("hashchange", show); show(); requestAnimationFrame(frame);
  window.PUMPS = { get game() { return game; } };      // handy for testing in the console
})();
