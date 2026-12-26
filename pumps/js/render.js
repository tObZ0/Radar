/* Draws a game state onto the low-resolution canvas. */
(function () {
  "use strict";
  const A = window.PumpsArt, { T } = window.PumpsLevels, E = window.PumpsEngine;
  const FRONT = 208;                       // top of the foreground grass strip
  let cv, g, dirt, W = 400, H = 240, OY = 0;
  const pipes = {}, pipe = h => pipes[h] || (pipes[h] = A.pipe(h));

  function init(canvas) { cv = canvas; g = cv.getContext("2d"); dirt = g.createPattern(A.DIRT, "repeat"); size(); addEventListener("resize", size); }
  function size() {
    const d = window.devicePixelRatio || 1, w = innerWidth * d, h = innerHeight * d;
    const s = Math.max(1, Math.floor(Math.min(w / 236, h / 232)));
    W = Math.ceil(w / s); H = Math.ceil(h / s);
    cv.width = W; cv.height = H; cv.style.width = W * s / d + "px"; cv.style.height = H * s / d + "px";
    g.imageSmoothingEnabled = false; dirt = g.createPattern(A.DIRT, "repeat");
    OY = H <= 300 ? H - 240 : Math.round(H * .62) - 168;
  }
  const strip = (img, off, y) => { let x = -(((off | 0) % img.width) + img.width) % img.width; for (; x < W; x += img.width) g.drawImage(img, x, y); };

  function sky(cam, time, set) {
    const b = A.backdrop(set), hz = 180 + OY, n = 26;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), y = Math.floor(hz * i / n);
      g.fillStyle = `rgb(${8 + 118 * k * k | 0},${128 + 84 * k | 0},255)`; g.fillRect(0, y, W, Math.ceil(hz / n) + 1);
    }
    const span = Math.max(W + 60, 460);
    for (let i = 0; i < 7; i++) {
      const c = A.CLOUDS[i % 3], p = .05 + (i % 3) * .02;
      const x = ((i * 137 + 40 - cam * p - time * (1.5 + i % 3)) % span + span) % span - 50;
      g.drawImage(c, x | 0, 28 + (i * 47 % 74) + (H > 300 ? OY * .55 + (i % 2) * 40 : OY * .8) | 0);
    }
    strip(b.far, cam * .12, 72 + OY); strip(b.near, cam * .22 + 200, 116 + OY); strip(b.trees, cam * .34, 124 + OY);
  }

  function world(L, cam, time, got, fxCoins) {
    const c0 = Math.max(0, Math.floor(cam / T) - 1), c1 = Math.min(L.ground.length - 1, Math.ceil((cam + W) / T));
    // water behind the gaps
    g.fillStyle = "#0b2f73"; g.fillRect(0, 182 + OY, W, 40);
    g.fillStyle = "#2a63b8"; for (let x = -(cam % 8); x < W; x += 8) g.fillRect(x | 0, 181 + OY + (Math.sin(time * 2 + (x + cam)) > 0 ? 1 : 0), 5, 1);
    g.save(); g.translate(-cam, OY);
    for (const p of L.pipes) if (p.x > cam - 60 && p.x < cam + W + 20) g.drawImage(pipe(p.h + 1), p.x - 1, p.y);
    for (let c = c0; c <= c1; c++) {
      const y = L.ground[c], x = c * T; if (y === Infinity) continue;
      g.fillStyle = dirt; g.fillRect(x, y, T, 230 - y);
      if (y < 160) {                       // two brick rows, the lower one shifted half a brick
        g.drawImage(A.BRICK, x, y + 8); g.drawImage(A.BRICK, 8, 0, 8, 9, x, y + 16, 8, 9); g.drawImage(A.BRICK, 0, 0, 8, 9, x + 8, y + 16, 8, 9);
      }
      else if (c % 19 > 12) g.drawImage(A.BRICK, x, y + 13);
    }
    g.fillStyle = A.INK;
    for (let c = c0; c <= c1; c++) {       // edges and grass
      const y = L.ground[c], x = c * T; if (y === Infinity) continue;
      const l = c ? L.ground[c - 1] : y, r = c < L.ground.length - 1 ? L.ground[c + 1] : y;
      const cap = l !== y, end = r !== y;
      if (l > y) g.fillRect(x - 1, y, 2, Math.min(l, 230) - y);
      if (r > y) g.fillRect(x + T - 1, y, 2, Math.min(r, 230) - y);
      g.drawImage(A.GRASS, (c % 3) * 16, 0, 16, 11, x, y, 16, 11);
      if (cap && l > y) { g.fillStyle = "#123d0c"; g.fillRect(x - 2, y + 1, 1, 7); g.fillStyle = "#4fb82a"; g.fillRect(x - 1, y + 1, 1, 7); g.fillStyle = A.INK; }
      if (end && r > y) { g.fillStyle = "#123d0c"; g.fillRect(x + 17, y + 1, 1, 7); g.fillStyle = "#4fb82a"; g.fillRect(x + 16, y + 1, 1, 7); g.fillStyle = A.INK; }
    }
    for (const p of L.plats) if (p.x + p.w > cam && p.x < cam + W) {
      for (let x = 0; x < p.w; x += T) g.drawImage(A.PLAT, p.x + x, p.y);
      g.fillStyle = A.INK; g.fillRect(p.x - 1, p.y, 1, 15); g.fillRect(p.x + p.w, p.y, 1, 15);
    }
    if (L.finish) gate(L.finish + 14, L.top[Math.floor(L.finish / T)], time);
    const f = [0, 1, 2, 3][(time * 8 | 0) % 4];
    L.coins.forEach((c, i) => { if (!(got && got.has(i)) && c.x > cam - 10 && c.x < cam + W + 10) g.drawImage(A.COIN[f], c.x - 6 | 0, c.y - 8 | 0); });
    g.restore();
  }
  function gate(x, y, time) {
    for (const px of [x, x + 58]) {
      g.fillStyle = A.INK; g.fillRect(px - 1, y - 76, 8, 77); g.fillStyle = "#94572a"; g.fillRect(px, y - 75, 6, 75);
      g.fillStyle = "#c98240"; g.fillRect(px + 1, y - 75, 1, 75); g.fillStyle = "#ffc928"; g.fillRect(px - 1, y - 79, 8, 5);
    }
    g.fillStyle = A.INK; g.fillRect(x + 6, y - 71, 52, 18);
    for (let i = 0; i < 13; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? "#ffc928" : "#1f7a1c"; g.fillRect(x + 6 + i * 4, y - 70 + j * 4 + (Math.sin(time * 5 + i * .6) > .5 ? 1 : 0), 4, 4);
    }
  }
  function front(cam) {
    const y = FRONT + OY;
    g.save(); g.translate(-(cam % 96), y); g.fillStyle = dirt; g.fillRect(0, 0, W + 96, H - y + 1); g.restore();
    for (let x = -(cam % 48); x < W; x += 48) g.drawImage(A.GRASS, x, y);
  }
  const hero = (img, x, y, cam) => g.drawImage(img, Math.round(x - 9 - cam), Math.round(y - 33 + OY));

  function pose(s) {
    const R = A.RUNNER;
    if (s.state === "lost") return R.hurt;
    if (s.dash > 0) return R.dash;
    if (!s.ground) return s.vy < 40 ? R.jump : R.fall;
    if (s.blocked) return R.idle[0];
    return R.run[Math.floor(s.x / 9) % 8];
  }
  function game(s, v, time) {
    const cam = Math.max(0, Math.min(s.L.width - W, Math.round(v.cam)));
    sky(cam, time, window.PumpsLevels.LEVELS[s.index].hills); world(s.L, cam, time, s.got);
    g.save();
    for (const f of s.L.foes) {
      if (f.x > cam + W + 90 || f.x < cam - 120) continue;
      const e = E.foeAt(f, s.t), k = (s.t * 7 | 0) % 2;
      g.drawImage(f.kind === "fly" ? A.FOE.fly[k] : e.dir > 0 ? A.FOE.walkR[k] : A.FOE.walkL[k], e.x - 6 - cam | 0, Math.round(e.y - 19 + OY));
    }
    g.restore();
    v.trail.forEach((t, i) => { g.globalAlpha = .12 + .1 * i; hero(A.RUNNER.dash, t[0], t[1], cam); }); g.globalAlpha = 1;
    if (!(s.state === "lost" && s.cause === "fall" && s.y > 236)) hero(pose(s), s.x, s.y, cam);
    for (const p of v.bits) { g.fillStyle = p.c; g.fillRect(p.x - cam | 0, p.y + OY | 0, p.s, p.s); }
    front(cam);
  }
  function scene(L, time, still) {
    sky(0, time, 0); world(L, 0, time);
    const x = W > 340 ? 68 : 58;
    if (!still) hero(A.RUNNER.idle[(time * 1.6 | 0) % 2], x, L.top[Math.floor(x / T)], 0);
    front(0);
  }
  window.PumpsRender = { init, game, scene, view: () => ({ W, H, OY }) };
})();
