/* Small chip-style sound, made with Web Audio. The tune is original. */
(function () {
  "use strict";
  let ac, out, mus, on = true, timer, next = 0, beat = 0, playing = false;
  function wake() {
    if (!on) return false;
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        out = ac.createGain(); out.gain.value = .5; out.connect(ac.destination);
        mus = ac.createGain(); mus.gain.value = .28; mus.connect(out);
      }
      if (ac.state === "suspended") ac.resume();
      return true;
    } catch (e) { return false; }
  }
  function tone(f, t, len, type, vol, to, dest) {
    const o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(a); a.connect(dest || out); o.start(t); o.stop(t + len + .02);
  }
  const SFX = {
    jump: t => tone(240, t, .17, "square", .16, 620), coin: t => { tone(880, t, .06, "square", .12); tone(1320, t + .055, .2, "square", .12); },
    dash: t => tone(900, t, .2, "sawtooth", .13, 130), land: t => tone(120, t, .06, "triangle", .2, 60), click: t => tone(520, t, .06, "square", .12, 390),
    hit: t => { tone(320, t, .4, "sawtooth", .2, 60); tone(200, t + .1, .5, "square", .12, 45); }, fall: t => tone(520, t, .55, "triangle", .32, 60),
    clear: t => [392, 494, 587, 784, 698, 988].forEach((f, i) => tone(f, t + i * .11, .25, "square", .15))
  };
  const play = n => { if (SFX[n] && wake()) SFX[n](ac.currentTime); };
  const hz = n => 220 * 2 ** (n / 12);
  const LEAD = [7, , 10, 12, , 10, 7, , 5, , 7, 3, , , 5, , 7, , 12, 15, , 14, 12, , 10, , 12, 7, , , , , 8, , 12, 15, , 12, 8, , 7, , 10, 15, , , 14, , 12, , 10, 8, , 7, 5, , 7, , 2, 5, , , , ,];
  const BASS = [0, 0, -5, -5, 3, 3, -2, -2, -4, -4, 3, 3, -7, -7, -5, -5];
  function pump() {
    if (!ac || !playing) return;
    if (next < ac.currentTime) next = ac.currentTime + .05;
    while (next < ac.currentTime + .25) {
      const i = beat % 64, n = LEAD[i];
      if (n !== undefined) tone(hz(n + 3), next, .2, "square", .2, 0, mus);
      if (i % 2 === 0) tone(hz(BASS[i >> 2] - 21 + (i % 4 ? 12 : 0)), next, .17, "triangle", .6, 0, mus);
      next += .135; beat++;
    }
  }
  function music(go) {
    playing = go && on; clearInterval(timer);
    if (playing && wake()) { next = 0; timer = setInterval(pump, 80); pump(); }
  }
  window.PumpsAudio = { play, music, set: v => { on = v; if (!v) music(false); } };
})();
