/* Everything saved on this device, under one localStorage key. */
(function () {
  "use strict";
  const KEY = "pumps.v1", num = v => (Number.isFinite(v) && v >= 0 ? v : 0), list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === "object") : []);
  let raw = {}, ok = true;
  try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { raw = {}; }
  const d = {
    name: String(raw.name || "PLAYER").slice(0, 12), sound: raw.sound !== false, unlocked: Math.max(1, num(raw.unlocked)),
    coins: num(raw.coins), earned: num(raw.earned), wallet: String(raw.wallet || ""), nextId: Math.max(1, num(raw.nextId)),
    best: raw.best && typeof raw.best === "object" ? raw.best : {}, runs: list(raw.runs), board: list(raw.board), claims: list(raw.claims)
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); ok = true; } catch (e) { ok = false; } return ok; };

  function addRun(r) {                      // r: {level, score, coins, pumpfun, cleared, dist}
    const run = { ...r, id: d.nextId++, name: d.name, at: Date.now() };
    d.coins += r.coins; d.earned += r.pumpfun;
    d.runs.unshift(run); d.runs.length = Math.min(d.runs.length, 30);
    d.board.push({ id: run.id, name: d.name, score: r.score, coins: r.coins });
    d.board.sort((a, b) => b.score - a.score || b.coins - a.coins); d.board.length = Math.min(d.board.length, 20);
    const b = d.best[r.level] || { score: 0, dist: 0 };
    d.best[r.level] = { score: Math.max(num(b.score), r.score), dist: Math.max(num(b.dist), r.dist) };
    if (r.cleared) d.unlocked = Math.max(d.unlocked, r.level + 2);
    save(); return run;
  }
  function rename(id, name) {
    d.name = name; for (const q of [...d.board, ...d.runs]) if (q.id === id) q.name = name;
    save();
  }
  const claimed = () => d.claims.reduce((s, c) => s + num(c.amount), 0);
  const claimable = () => Math.max(0, d.earned - claimed());
  function claim(wallet) {
    const c = { id: d.nextId++, wallet, amount: claimable(), at: Date.now() };
    d.wallet = wallet; d.claims.unshift(c);
    if (!save()) { d.claims.shift(); return null; }
    return c;
  }
  const cancel = id => { d.claims = d.claims.filter(c => c.id !== id); save(); };

  const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  function b58len(s) {                      // decoded byte length, or -1
    const by = [];
    for (const ch of s) {
      let c = B58.indexOf(ch); if (c < 0) return -1;
      for (let i = 0; i < by.length; i++) { c += by[i] * 58; by[i] = c & 255; c >>= 8; }
      while (c) { by.push(c & 255); c >>= 8; }
    }
    for (const ch of s) { if (ch !== "1") break; by.push(0); }
    return by.length;
  }
  // "ok" | "empty" | "secret" | "bad"
  function checkWallet(s) {
    s = s.trim(); if (!s) return "empty";
    if (s.split(/[\s,]+/).length >= 6 || s[0] === "[") return "secret";
    if (s.length > 50) return "secret";
    return s.length >= 32 && s.length <= 44 && b58len(s) === 32 ? "ok" : "bad";
  }
  window.PumpsStore = { d, save, addRun, rename, claimable, claim, cancel, checkWallet, working: () => ok };
})();
