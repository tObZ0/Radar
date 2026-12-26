/* Game rules only: no drawing, no page code. */
(function (root) {
  "use strict";
  const { T, build, LEVELS } = root.PumpsLevels;
  const P = {
    W: 12, H: 26, STEP: 1 / 120,
    RUN: 108, FAST: 142, SLOW: 62, DASH: 270, DASH_TIME: .22, DASH_WAIT: .75,
    GRAV: 920, JUMP: 356, CUT: 150, FALL: 330, COYOTE: .09, BUFFER: .13, FLOOR: 206
  };

  function create(index, cfg) {
    const L = build(LEVELS[index].def);
    return {
      index, L, cfg, t: 0, x: 48, y: L.top[3], vx: 0, vy: 0, ground: true, blocked: false,
      coy: 0, buf: 0, dash: 0, wait: 0, coins: 0, got: new Set(),
      state: "run", endT: 0, cause: "", events: [], best: 0
    };
  }
  const foeAt = (f, t) => {
    if (f.kind === "fly") return { x: f.x, y: f.y + Math.sin(t * 2.3 + f.x) * f.range, dir: -1 };
    const span = f.range * 2, d = (t * 26 + f.x) % span;
    return d < f.range ? { x: f.x + d, y: f.y, dir: 1 } : { x: f.x + span - d, y: f.y, dir: -1 };
  };
  const score = g => Math.floor(Math.max(0, g.best) / T) * g.cfg.POINTS_PER_TILE +
    g.coins * g.cfg.POINTS_PER_COIN + (g.state === "clear" ? g.cfg.POINTS_FOR_CLEAR : 0);

  function lose(g, cause) {
    g.state = "lost"; g.cause = cause; g.endT = 0; g.events.push(cause);
    g.dash = 0; if (cause === "hit") { g.vy = -250; g.vx = -45; }
  }

  // input: {jump: held, jumpPress: edge, dashPress: edge, fast, slow}
  function step(g, input) {
    const dt = P.STEP, L = g.L;
    g.t += dt;
    if (g.state === "lost") {
      g.endT += dt;
      if (g.cause === "hit") { g.vy += P.GRAV * dt; g.x += g.vx * dt; g.y += g.vy * dt; }
      else g.y += 60 * dt;
      return;
    }
    if (g.state === "clear") g.endT += dt;
    if (input.jumpPress && g.state === "run") g.buf = P.BUFFER;
    g.wait = Math.max(0, g.wait - dt);
    if (input.dashPress && g.wait === 0 && g.state === "run") {
      g.dash = P.DASH_TIME; g.wait = P.DASH_WAIT; g.vy = 0; g.events.push("dash");
    }

    // sideways
    const want = input.fast ? P.FAST : input.slow ? P.SLOW : P.RUN;
    if (g.dash > 0) { g.dash -= dt; g.vx = P.DASH; if (g.dash <= 0) g.vx = want; }
    else { const a = (g.ground ? 700 : 420) * dt; g.vx += Math.max(-a, Math.min(a, want - g.vx)); }
    g.x += g.vx * dt; g.blocked = false;
    const rc = Math.floor((g.x + P.W) / T), wall = L.top[rc];
    if (wall < g.y - 5) { g.x = rc * T - P.W - .01; g.blocked = true; g.vx = Math.min(g.vx, 40); }
    else if (wall < g.y && g.vy >= 0) g.y = wall;       // forgive a toe on the ledge

    // up and down
    if (g.ground) g.coy = P.COYOTE; else g.coy -= dt;
    g.buf -= dt;
    if (g.buf > 0 && g.coy > 0) {
      g.vy = -P.JUMP; g.buf = 0; g.coy = 0; g.ground = false; g.dash = 0; g.events.push("jump");
    }
    if (!input.jump && g.vy < -P.CUT) g.vy = -P.CUT;
    if (g.dash > 0) g.vy = 0; else g.vy = Math.min(P.FALL, g.vy + P.GRAV * dt);
    const was = g.y; g.y += g.vy * dt;
    const air = !g.ground; g.ground = false;
    if (g.vy >= 0) {
      let floor = Infinity;
      for (let c = Math.floor(g.x / T); c <= Math.floor((g.x + P.W) / T); c++)
        if (was <= L.top[c] + 5) floor = Math.min(floor, L.top[c]);
      for (const p of L.plats)
        if (g.x + P.W > p.x && g.x < p.x + p.w && was <= p.y + 1) floor = Math.min(floor, p.y);
      if (g.y >= floor) { if (air && g.vy > 120) g.events.push("land"); g.y = floor; g.vy = 0; g.ground = true; }
    }
    g.best = Math.max(g.best, g.x - 48);
    if (g.state !== "run") return;

    for (let i = 0; i < L.coins.length; i++) {
      const c = L.coins[i];
      if (c.x < g.x - 8 || c.x > g.x + P.W + 8 || g.got.has(i)) continue;
      if (c.y > g.y - P.H - 7 && c.y < g.y + 6) { g.got.add(i); g.coins++; g.events.push({ coin: c }); }
    }
    if (g.y > P.FLOOR) return lose(g, "fall");
    for (const f of L.foes) {
      if (Math.abs(f.x - g.x) > 160) continue;
      const e = foeAt(f, g.t);
      if (g.x + P.W - 1 > e.x + 3 && g.x + 1 < e.x + 13 && g.y > e.y - 11 && g.y - P.H + 3 < e.y - 1) return lose(g, "hit");
    }
    if (g.x > L.finish) { g.state = "clear"; g.endT = 0; g.events.push("clear"); }
  }
  root.PumpsEngine = { P, create, step, score, foeAt };
})(typeof window === "undefined" ? globalThis : window);
