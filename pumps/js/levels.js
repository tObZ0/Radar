/* Levels are written as short strings of pieces, left to right.
     f8   flat ground, 8 tiles           g3 / G3  gap (G adds an arc of coins)
     u2   step the ground up 2 tiles     d2       step the ground down 2 tiles
     p2   green pipe, 2 tiles tall       P2       the same, with coins above it
     c5   5 coins at running height      C5       5 coins you must jump for
     b5   floating bricks with coins     k3       gap, small island, gap
     e    walking Dump                   v        flying Dump
   Keep at least 10 flat tiles at the end: the finish gate stands there. */
(function (root) {
  "use strict";
  const T = 16, BASE = 168;

  const LEVELS = [
    { name: "Sunny Start", note: "Small gaps, a few pipes", hills: 0, def:
      "f14 c5 f4 g2 f6 c4 p2 f7 C5 f4 u2 f8 c4 d2 f3 G3 f8 p2 f6 p2 f8 e f5 b5 f6 G3 f5 u1 f6 c5 d1 f6 p3 f8 C5 f3 g3 f9 e f6 k3 f8 c5 f3 p2 f5 P2 f10 G3 f6 b6 f6 c6 f14" },
    { name: "Pipe Valley", note: "Pipes in rows, wider gaps", hills: 1, def:
      "f12 c4 p2 f5 P2 f5 p3 f7 G3 f6 e f4 G4 f6 u2 f5 P2 f6 g3 f5 c4 d1 f5 e f4 d1 f4 k3 f6 p3 f5 P3 f6 G4 f5 b6 f4 v f7 p2 f6 G3 f4 u1 f4 G4 f5 u1 f5 e f5 C5 d2 f4 g4 f7 P2 f4 p3 f6 e f5 k4 f7 c5 G4 f6 p3 f6 v f6 c6 f14" },
    { name: "Broken Ridge", note: "Broken ground, flying Dumps", hills: 2, def:
      "f12 C4 G4 f6 p3 f4 p2 f5 G4 f5 e f4 P2 f4 g3 f3 u2 f4 G4 f4 v f5 u1 f4 g4 f5 p2 f5 G4 f4 c4 d3 f4 k4 f5 P3 f5 p3 f6 e f3 G4 f5 v f4 p2 f4 P2 f4 G5 f6 b6 f3 e f4 g4 f4 u1 G4 f5 u1 f4 P3 f5 e f4 G4 f5 v f5 d2 k4 f6 p3 f4 p2 f4 P3 f5 p2 f6 G5 f6 e f4 c5 g4 f5 v f5 G4 f6 c6 f14" },
    { name: "Skyline Dash", note: "Long gaps built for the dash", hills: 3, def:
      "f12 c4 G5 f5 P3 f4 G5 f5 e f3 g4 f4 v f4 G6 f6 p3 f4 P3 f4 p3 f4 p2 f5 k4 f4 e f3 u2 f3 G5 f4 u1 f4 v f3 G5 f4 P2 f4 d1 g5 f5 e f4 G6 f6 d2 b6 f3 v f3 k5 f5 p3 f4 G5 f4 P3 f4 p3 f5 e f3 G5 f4 p2 f4 v f4 G6 f6 e f3 u1 f3 G5 f5 p3 f4 P2 f4 k5 f5 v f4 P3 f4 p3 f4 G6 f6 e f4 G5 f5 C6 f4 k4 f6 P3 f5 c8 f14" }
  ];

  function build(def) {
    const L = { ground: [], top: [], pipes: [], plats: [], coins: [], foes: [] };
    let h = 0;
    const y = () => BASE - h * T;
    const flat = n => { while (n-- > 0) { L.ground.push(y()); L.top.push(y()); } };
    const gap = n => { while (n-- > 0) { L.ground.push(Infinity); L.top.push(Infinity); } };
    const px = () => L.top.length * T;
    const coins = (x, n, yy) => { for (let i = 0; i < n; i++) L.coins.push({ x: x + i * T + 8, y: yy }); };
    const arc = (x, w, up) => {
      const n = Math.max(3, Math.round(w / T));
      for (let i = 0; i < n; i++) {
        const k = (i + .5) / n * 2 - 1;
        L.coins.push({ x: x + (i + .5) * w / n, y: y() - up - 22 * (1 - k * k) });
      }
    };
    for (const tok of def.trim().split(/\s+/)) {
      const c = tok[0], n = +tok.slice(1) || 0, x = px();
      switch (c) {
        case "f": flat(n); break;
        case "u": h += n; break;
        case "d": h -= n; break;
        case "g": gap(n); break;
        case "G": arc(x, n * T, 34); gap(n); break;
        case "c": coins(x, n, y() - 14); flat(n); break;
        case "C": coins(x, n, y() - 58); flat(n); break;
        case "p": case "P":
          L.pipes.push({ x, y: y() - n * T, h: n * T });
          if (c === "P") arc(x - T, 4 * T, n * T + 22);
          flat(2);
          L.top[L.top.length - 1] = L.top[L.top.length - 2] = y() - n * T;
          break;
        case "b":
          L.plats.push({ x, y: y() - 48, w: n * T });
          coins(x, n, y() - 48 - 14); coins(x + T, n - 2, y() - 14); flat(n); break;
        case "k":
          gap(n); L.plats.push({ x: px(), y: y(), w: 3 * T });
          coins(px(), 3, y() - 14); gap(3 + n); break;
        case "e": L.foes.push({ kind: "walk", x: x + T, y: y(), range: 5 * T - 4 }); flat(7); break;
        case "v": L.foes.push({ kind: "fly", x: x + 3 * T, y: y() - 46, range: 28 }); flat(6); break;
      }
    }
    L.width = px();
    L.finish = L.width - 9 * T;
    return L;
  }
  root.PumpsLevels = { LEVELS, build, T, BASE };
})(typeof window === "undefined" ? globalThis : window);
