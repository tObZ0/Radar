/* All art is original and drawn by this file at start-up. No image files. */
(function () {
  "use strict";
  const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const rng = s => () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6d2b79f5 | 0), ((s ^ s >>> 13) >>> 0) / 4294967296);
  const rect = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const INK = "#1b0f08";

  function outline(c, col) {
    const g = c.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0);
    const w = c.width, h = c.height, s = g.getImageData(0, 0, w, h).data;
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && s[(y * w + x) * 4 + 3] > 0;
    g.fillStyle = col;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x, y, 1, 1);
    return c;
  }
  function stamp(g, rows, pal, ox, oy) {
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) rect(g, pal[ch], ox + x, oy + y, 1, 1); }));
  }
  function flip(c) {
    const o = mk(c.width, c.height), g = o.getContext("2d");
    g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0); return o;
  }

  /* ---- The runner: lime cap, green shirt, brown overalls, copper ponytail ---- */
  const RP = {
    L: "#a6e22e", l: "#6cab14", h: "#e2ff8a", H: "#d9672a", j: "#94400f", S: "#ffd0a1", s: "#e39a66",
    W: "#ffffff", K: "#23140c", G: "#35b233", g: "#1c7a26", B: "#94572a", b: "#643616", Y: "#ffd23f", M: "#b34a35"
  };
  const HEAD = [
    ".......LLLLLLL........",
    ".....LLhhhLLLLL.......",
    "....LLhhLLLLLLLL......",
    "....LLLLLLLLLLLL......",
    "....lLLLLLLLLLLLLLLL..",
    "....llllllllllLLLLLLL.",
    "..HHHHHHHHSSSSllllll..",
    ".HHHjHHHSSSSWKSS......",
    ".HHj.HHHSSSSWKSS......",
    ".HHj..HjsSSSSSSSS.....",
    "..Hj...jSSSSSSSS......",
    "........sSSSSMM.......",
    ".........ssSSS........"
  ];
  const BODY = [
    ".......GGGGGG.........",
    "......GGBGGBGG........",
    "......GGBGGBGG........",
    "......GGYBBYGG........",
    "......GgBBBBBG........",
    "......gbBBBBBB........",
    "......bBBBBBBB........",
    "......bbBBBBBB........"
  ];
  function limb(g, x0, y0, x1, y1, r, col) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= n; i++) rect(g, col, Math.round(x0 + (x1 - x0) * i / n - r / 2), Math.round(y0 + (y1 - y0) * i / n - r / 2), r, r);
  }
  const rad = Math.PI / 180;
  function leg(g, thigh, knee, back, bob) {
    const x = back ? 11.5 : 9.5, y = 21 + bob, a = thigh * rad, b = (thigh - knee) * rad;
    const kx = x + Math.sin(a) * 4.5, ky = y + Math.cos(a) * 4.5, fx = kx + Math.sin(b) * 4.5, fy = ky + Math.cos(b) * 4.5;
    const c = back ? RP.b : RP.B;
    if (!back) { limb(g, x, y + 1, kx, ky, 5, RP.b); limb(g, kx, ky, fx, fy, 4, RP.b); }
    limb(g, x, y, kx, ky, 4, c); limb(g, kx, ky, fx, fy, 3, c);
    const X = Math.round(fx - 2), Y = Math.round(fy);
    if (thigh - knee < -50) { rect(g, back ? "#c9cfd6" : "#fff", X - 1, Y - 2, 3, 5); rect(g, "#e5484d", X - 1, Y - 2, 1, 5); }
    else { rect(g, back ? "#c9cfd6" : "#fff", X, Y - 1, 6, 2); rect(g, back ? "#c9cfd6" : "#fff", X, Y - 2, 4, 1); rect(g, "#e5484d", X, Y + 1, 6, 1); }
  }
  function arm(g, a, bend, back, bob) {
    const x = back ? 12.5 : 8, y = 15.5 + bob, p = a * rad, q = (a + bend) * rad;
    const ex = x + Math.sin(p) * 4, ey = y + Math.cos(p) * 4, hx = ex + Math.sin(q) * 4, hy = ey + Math.cos(q) * 4;
    if (!back) { limb(g, x, y, ex, ey, 5, "#125219"); limb(g, ex, ey, hx, hy, 5, "#125219"); }
    limb(g, x, y, ex, ey, 3, back ? RP.g : RP.G); limb(g, ex, ey, hx, hy, 3, back ? RP.g : RP.G);
    limb(g, hx, hy, hx, hy, 3, back ? RP.s : RP.S);
  }
  // pose: [front leg thigh, knee, back leg thigh, knee, front arm, bend, back arm, bend, bob]
  function runner(p) {
    const c = mk(32, 36), g = c.getContext("2d"); g.translate(5, 2);
    const bob = p[8] || 0;
    arm(g, p[6], p[7], true, bob); leg(g, p[2], p[3], true, bob);
    stamp(g, BODY, RP, 0, 13 + bob); leg(g, p[0], p[1], false, bob);
    stamp(g, HEAD, RP, 0, bob); arm(g, p[4], p[5], false, bob);
    return outline(c, INK);
  }
  const run = [];
  for (let i = 0; i < 8; i++) {
    const t = i / 8 * Math.PI * 2, L = a => [8 + 48 * Math.sin(a), 12 + 78 * Math.max(0, Math.cos(a))];
    run.push(runner([...L(t), ...L(t + Math.PI), -50 * Math.sin(t), 80, 50 * Math.sin(t), 80, i % 4 === 1 || i % 4 === 2 ? -1 : 0]));
  }
  const RUNNER = {
    run, idle: [runner([4, 6, -4, 2, -8, 26, 12, 24, 0]), runner([4, 6, -4, 2, -10, 30, 14, 28, 0])],
    jump: runner([72, 88, -22, 34, -58, 40, 112, 30, 0]), fall: runner([42, 40, -30, 42, -84, 24, 84, 24, 0]),
    dash: runner([58, 18, -62, 20, -72, 10, 74, 20, 1]), hurt: runner([58, 30, -40, 30, -110, 10, 120, 10, 0])
  };

  /* ---- Dumps: grumpy red blocks with horns ---- */
  const DUMP = [
    "..D..........D..", "..DD........DD..", "...RRRRRRRRRR...", "..RoooRRRRRRRR..", ".RooRRRRRRRRRRR.", ".RKKKRRRRRRKKKR.",
    ".RWKKKRRRRKKKWR.", ".RWWKRRRRRRKWWR.", ".RWWWRRRRRRWWWR.", ".RRRRRRRRRRRRRR.", ".RRRKKKKKKKKRRR.", ".rRRKWKWWKWKRRr.",
    ".rrRRRRRRRRRRrr.", "..rrrrrrrrrrrr.."
  ];
  function dump(pal, step, wings) {
    const c = mk(28, 22), g = c.getContext("2d"), up = wings && step;
    if (wings) for (const [x, d] of [[5, -1], [22, 1]]) for (let i = 0; i < 5; i++)
      rect(g, i < 3 ? "#f3e8ff" : "#bfa3e8", x + d * i, (up ? 5 : 9) + (up ? -i : i) + 1, 1, 5 - (i >> 1));
    stamp(g, DUMP, pal, 6, 3);
    if (!wings) { rect(g, "#4a1512", step ? 8 : 9, 17, 4, 2); rect(g, "#4a1512", step ? 17 : 16, 17, 4, 2); }
    return outline(c, "#2a0808");
  }
  const red = { R: "#e2403a", r: "#a3211f", o: "#ff8a75", K: "#2a0808", W: "#fff", D: "#ffe2a8" };
  const vio = { ...red, R: "#9a4fd8", r: "#652ba0", o: "#cf9bff" };
  const walk = [dump(red, 0), dump(red, 1)], fly = [dump(vio, 0, 1), dump(vio, 1, 1)];
  const FOE = { walkL: walk, walkR: walk.map(flip), fly };

  /* ---- Coin, 4 turns ---- */
  const COIN = [5, 4, 1.5, 4].map(r => {
    const c = mk(13, 17), g = c.getContext("2d");
    for (let y = 0; y < 15; y++) {
      const w = Math.max(1, Math.round(r * Math.sqrt(Math.max(0, 1 - ((y - 7) / 7.6) ** 2))));
      for (let x = -w; x < w; x++) rect(g, x < -w + 1 ? "#fff2a0" : x >= w - 1 ? "#b86a00" : Math.abs(x + .5) < r * .72 && Math.abs(y - 7) < 5 ? "#ffc61a" : "#f29d0a", 6 + x, 1 + y, 1, 1);
    }
    if (r > 2) { rect(g, "#a85c00", r > 4 ? 5 : 5, 5, 2, 7); rect(g, "#fff2a0", r > 4 ? 4 : 4, 4, 1, 7); }
    return outline(c, "#4a2600");
  });

  /* ---- Dirt: packed cobbles, seamless 96 x 96 ---- */
  function dirt() {
    const N = 96, c = mk(N, N), g = c.getContext("2d"), r = rng(7), pts = [], q = 8;
    for (let y = 0; y < q; y++) for (let x = 0; x < q; x++)
      pts.push([(x + .5 + (y % 2) * .5 + (r() - .5) * .55) * N / q, (y + .5 + (r() - .5) * .55) * N / q, r()]);
    const tone = ["#7a3d14", "#8a4818", "#9a531c", "#a85e22"];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let a = 1e9, b = 1e9, who, dx0, dy0;
      for (const p of pts) {
        let dx = x - p[0], dy = y - p[1];
        dx -= Math.round(dx / N) * N; dy -= Math.round(dy / N) * N;
        const u = dx * .8 + dy * .55, v = dy * .85 - dx * .3, d = Math.sqrt(u * u * 1.25 + v * v * .8);
        if (d < a) { b = a; a = d; who = p; dx0 = dx; dy0 = dy; } else if (d < b) b = d;
      }
      const e = b - a, lit = -dx0 - dy0 * 1.2;
      rect(g, e < 1.3 ? "#3a1a08" : e < 2.6 && lit < 0 ? "#5e2d0e" : lit > 4 && e < 4 ? "#c98240" : lit > 2.5 ? "#b56a2b" : tone[who[2] * 4 | 0], x, y, 1, 1);
    }
    return c;
  }
  const DIRT = dirt();

  const GRASS = (() => {                       // 48 wide strip, fringe hangs below
    const c = mk(48, 11), g = c.getContext("2d"), r = rng(21);
    for (let x = 0; x < 48; x++) {
      const d = 6 + [0, 2, 3, 1][x % 4] + (r() > .7 ? 1 : 0);
      rect(g, "#123d0c", x, 0, 1, d); rect(g, "#2c8a1c", x, 1, 1, d - 2); rect(g, "#4fb82a", x, 1, 1, 4 + (x % 4 === 2 ? 1 : 0)); rect(g, "#a5e84a", x, 1, 1, 1);
      if (r() > .5) rect(g, "#7ed338", x, 2, 1, 1);
    }
    return c;
  })();
  const BRICK = (() => {
    const c = mk(16, 9), g = c.getContext("2d");
    rect(g, "#3a1a08", 0, 0, 16, 9); rect(g, "#a65a26", 1, 1, 14, 7); rect(g, "#d08a4a", 1, 1, 14, 1); rect(g, "#7a3d14", 1, 6, 14, 2);
    return c;
  })();
  const PLAT = (() => {
    const c = mk(16, 15), g = c.getContext("2d");
    rect(g, INK, 0, 0, 16, 15); rect(g, "#a65a26", 0, 5, 16, 9);
    rect(g, "#3a1a08", 0, 9, 16, 1); rect(g, "#3a1a08", 7, 5, 1, 4); rect(g, "#3a1a08", 15, 10, 1, 4);
    rect(g, "#d08a4a", 0, 10, 15, 1); g.drawImage(GRASS, 0, 0, 16, 8, 0, 0, 16, 7);
    return c;
  })();

  function pipe(h) {
    const c = mk(34, h), g = c.getContext("2d");
    const band = (x, y, w, hh) => {
      const cols = ["#0f5a12", "#2f9e22", "#8be04a", "#c9ff86", "#8be04a", "#45b52c", "#2f9e22", "#23841c", "#16641a", "#0f4c14"], at = [0, .06, .14, .2, .27, .36, .52, .68, .8, .92, 1];
      cols.forEach((q, i) => { const a = Math.round(at[i] * w); rect(g, q, x + a, y, Math.round(at[i + 1] * w) - a, hh); });
      for (let yy = 0; yy < hh; yy++) for (const k of [.52, .68, .8]) if (yy % 2) rect(g, "#1b7319", x + Math.round(k * w) - 1, y + yy, 1, 1);
    };
    rect(g, "#06240a", 3, 12, 28, h - 12); band(4, 12, 26, h - 12);
    rect(g, "#0b3b0e", 4, 13, 26, 2);
    rect(g, "#06240a", 0, 0, 34, 13); band(1, 1, 32, 11);
    rect(g, "#c9ff86", 2, 1, 30, 1); rect(g, "#16641a", 1, 11, 32, 1);
    return c;
  }

  /* ---- Backdrop strips: each repeats every 640 px ---- */
  const hillSets = [
    ["#7cc47a", "#5fae6b", "#4f9d62", "#3c8a57", "#2d7450"], ["#8fcf6d", "#6eb85c", "#5aa552", "#3f8f4c", "#2f7844"],
    ["#74c39b", "#57ab87", "#479977", "#318468", "#246d58"], ["#a3cf62", "#84b852", "#6da548", "#4c8c42", "#38753c"]
  ];
  function hills(set, seed, n, lo, hi, H) {
    const W = 640, c = mk(W, H), g = c.getContext("2d"), r = rng(seed), top = new Array(W).fill(H), who = new Array(W);
    for (let i = 0; i < n; i++) {
      const cx = (i + .5 + (r() - .5) * .5) * W / n, ht = lo + r() * (hi - lo), sl = .62 + r() * .22;
      for (let x = 0; x < W; x++) {
        let d = Math.abs(x - cx); d = Math.min(d, W - d);
        const y = H - ht + (d < 9 ? d * d / 18 : 4.5 + (d - 9) * sl) + Math.sin(x * .9) * .6;
        if (y < top[x]) { top[x] = y; let s = x - cx; if (s > W / 2) s -= W; if (s < -W / 2) s += W; who[x] = s; }
      }
    }
    for (let x = 0; x < W; x++) {
      const y0 = Math.max(0, Math.round(top[x])); if (y0 >= H) continue;
      rect(g, set[1], x, y0, 1, H - y0); rect(g, set[3], x, y0, 1, 1);
      if (who[x] < 2) rect(g, set[0], x, y0 + 1, 1, 3);
      for (let y = y0 + 1; y < H; y++) {
        const shade = who[x] - (y - y0) * .25;
        if (shade > 6 && (shade > 16 || (x + y) % 2)) rect(g, set[2], x, y, 1, 1);
        else if (r() > .985) rect(g, set[2], x, y, 3, 1);
      }
    }
    return c;
  }
  function trees(set, seed) {
    const W = 640, H = 64, c = mk(W, H), g = c.getContext("2d"), r = rng(seed), blobs = [];
    for (let i = 0; i < 15; i++) {
      const x = i * W / 15 + r() * 20, t = 12 + r() * 30;
      for (let k = 0; k < 6; k++) blobs.push([x + (r() - .5) * 38, H - t * (1 - Math.abs(r() - .5)) + 6 + k * 3, 7 + r() * 6]);
    }
    blobs.sort((a, b) => a[1] - b[1]);
    for (const [bx, by, br] of blobs) for (let y = -br | 0; y <= br; y++) for (let x = -br | 0; x <= br; x++) {
      const d = Math.hypot(x, y) + Math.sin(Math.atan2(y, x) * 7) * .7; if (d > br) continue;
      const k = x + y, X = ((Math.round(bx + x) % W) + W) % W;
      rect(g, d > br - 1.1 ? set[4] : k < -br * .5 && (x + y * 3) % 3 ? set[2] : k > br * .5 ? set[4] : set[3], X, Math.round(by + y), 1, 1);
    }
    return c;
  }
  const backs = [];
  const backdrop = i => backs[i] || (backs[i] = {
    far: hills(hillSets[i], 11 + i * 5, 6, 60, 108, 112), near: hills(hillSets[i].slice(1).concat(hillSets[i][4]), 40 + i, 5, 34, 66, 70), trees: trees(hillSets[i], 90 + i)
  });

  function cloud(seed, w, h) {
    const c = mk(w, h), g = c.getContext("2d"), r = rng(seed), b = [];
    for (let i = 0; i < 9; i++) { const u = (i + .5) / 9, k = 1 - Math.abs(u * 2 - 1); b.push([w * (.1 + u * .8), h * (.86 - k * .42 - r() * .08), h * (.13 + k * .24 + r() * .06)]); }
    const hit = (x, y) => b.some(q => (x - q[0]) ** 2 + (y - q[1]) ** 2 < q[2] ** 2) || (y > h * .72 && y < h - 2 && x > w * .08 + (y % 3) && x < w * .92 - (y % 4));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hit(x, y)) {
      const low = y > h * .74 + Math.sin(x * .7) * 2, mid = !hit(x + 2, y + 3);
      rect(g, low ? "#b9defa" : mid ? "#dff1ff" : "#ffffff", x, y, 1, 1);
    }
    return c;
  }
  const CLOUDS = [cloud(3, 46, 24), cloud(8, 32, 17), cloud(15, 40, 20)];

  /* ---- Logo ---- */
  const GLYPH = {
    P: ["XXXXXXX.", "XXXXXXXX", "XXX..XXX", "XXX..XXX", "XXXXXXXX", "XXXXXXX.", "XXX.....", "XXX.....", "XXX....."],
    U: ["XXX..XXX", "XXX..XXX", "XXX..XXX", "XXX..XXX", "XXX..XXX", "XXX..XXX", "XXX..XXX", "XXXXXXXX", ".XXXXXX."],
    M: ["XXX.....XXX", "XXXX...XXXX", "XXXXX.XXXXX", "XXXXXXXXXXX", "XXX.XXX.XXX", "XXX..X..XXX", "XXX.....XXX", "XXX.....XXX", "XXX.....XXX"],
    S: [".XXXXXXX", "XXXXXXXX", "XXX.....", "XXXXXXX.", ".XXXXXXX", ".....XXX", ".....XXX", "XXXXXXXX", "XXXXXXX."]
  };
  function logo(cv) {
    const U = 3, face = mk(172, 42), f = face.getContext("2d"); let x = 6;
    const grad = ["#d9ff7a", "#b6f04a", "#8fe030", "#6fce26", "#52b81f", "#42a51b", "#348f18", "#2a7c16", "#226b14"];
    [..."PUMPS"].forEach((ch, i) => {
      const y0 = 6 + [0, 1, 0, 1, 0][i], G = GLYPH[ch];
      G.forEach((row, y) => [...row].forEach((q, k) => {
        if (q !== "X") return;
        const X = x + k * U, Y = y0 + y * U; rect(f, grad[y], X, Y, U, U);
        if (!y || G[y - 1][k] !== "X") rect(f, "#f4ffd0", X, Y, U, 1);
        if (y === 8 || G[y + 1][k] !== "X") rect(f, "#185a10", X, Y + 2, U, 1);
      }));
      x += G[0].length * U + 7;
    });
    const w = x + 1, out = mk(w, 42); out.getContext("2d").drawImage(face, 0, 0);
    outline(out, "#5a2c00"); outline(out, "#ffc928"); outline(out, "#f09a10"); outline(out, "#2a1404");
    cv.width = w; cv.height = 46; const g = cv.getContext("2d");
    const sh = mk(w, 42), s = sh.getContext("2d"); s.drawImage(out, 0, 0); s.globalCompositeOperation = "source-in"; rect(s, "#2a1404", 0, 0, w, 42);
    for (let d = 4; d > 0; d--) g.drawImage(sh, 0, d); g.drawImage(out, 0, 0);
  }

  window.PumpsArt = { RUNNER, FOE, COIN, DIRT, GRASS, BRICK, PLAT, CLOUDS, INK, pipe, backdrop, logo };
})();
