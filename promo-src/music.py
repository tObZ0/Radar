"""Original soundtrack for the Aetherpad promo. 45 s, 120 BPM, A minor. Pure numpy synthesis."""
import sys, wave
import numpy as np

SR = 44100
DUR = 45.0
N = int(SR * DUR)
BEAT = 0.5
rng = np.random.default_rng(5)

L = np.zeros(N); Rch = np.zeros(N)
send = np.zeros((2, N))  # reverb bus


def hz(m): return 440.0 * 2 ** ((m - 69) / 12)


def add(sig, t0, gain=1.0, pan=0.0, rev=0.0):
    i0 = int(t0 * SR)
    if i0 >= N: return
    sig = sig[: N - i0]
    lg, rg = gain * np.sqrt((1 - pan) / 2), gain * np.sqrt((1 + pan) / 2)
    L[i0:i0 + len(sig)] += sig * lg; Rch[i0:i0 + len(sig)] += sig * rg
    if rev:
        send[0, i0:i0 + len(sig)] += sig * lg * rev; send[1, i0:i0 + len(sig)] += sig * rg * rev


def tt(d): return np.arange(int(d * SR)) / SR


def env(d, a, r, total=None):
    t = tt(total or d); e = np.ones_like(t)
    e = np.minimum(e, t / max(a, 1e-4))
    e = np.where(t > d - r, np.clip((d - t) / max(r, 1e-4), 0, 1), e)
    return e


# ---------- instruments ----------
def saw(f, d, harm=14, det=0.0):
    t = tt(d); s = np.zeros_like(t)
    for n in range(1, harm + 1):
        s += np.sin(2 * np.pi * f * n * (1 + det) * t) / n * np.exp(-n / 6)
    return s


def pad(midis, d, harm):
    s = sum(saw(hz(m), d, harm, det) for m in midis for det in (-0.004, 0.0035))
    return s / (len(midis) * 2.2) * env(d, 0.5, 0.9)


def bass(m, d):
    t = tt(d); f = hz(m)
    s = np.tanh(2.2 * np.sin(2 * np.pi * f * t)) + 0.35 * np.sin(2 * np.pi * f * 2 * t)
    return s * np.exp(-t * 5) * env(d, 0.004, 0.03)


def kick():
    t = tt(0.45); f = 44 + 110 * np.exp(-t * 32)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 7) + 0.25 * rng.standard_normal(len(t)) * np.exp(-t * 300)


def clap():
    t = tt(0.3); n = rng.standard_normal(len(t)); n = np.diff(n, prepend=0)
    e = np.exp(-t * 22) + 0.6 * np.exp(-np.maximum(t - 0.012, 0) * 60) * (t > 0.012)
    return n * e * 0.5


def hat(d=0.05):
    t = tt(d); n = np.diff(rng.standard_normal(len(t)), prepend=0)
    return np.diff(n, prepend=0) * np.exp(-t * 70) * 0.35


def pluck(m, d=0.22, harm=7):
    t = tt(d); f = hz(m); s = np.zeros_like(t)
    for n in range(1, harm + 1, 2):
        s += np.sin(2 * np.pi * f * n * t) / n
    return s * np.exp(-t * 16) * 0.6


def bell(m, d=1.6):
    t = tt(d); f = hz(m)
    s = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 3) + 0.25 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 6)
    return s * np.exp(-t * 2.6) * 0.5


def riser(d):
    t = tt(d); p = t / d
    n = np.diff(rng.standard_normal(len(t)), prepend=0) * p ** 2.2
    f = 180 * (12 ** p); sw = np.sin(2 * np.pi * np.cumsum(f) / SR) * p ** 2 * 0.35
    return (n * 0.5 + sw) * env(d, 0.05, 0.02)


def whoosh(d):
    t = tt(d); p = t / d
    n = rng.standard_normal(len(t)); n = np.convolve(n, np.ones(6) / 6, mode="same")
    return n * np.sin(np.pi * p) ** 2 * 0.9


def impact(big=1.0):
    t = tt(3.0); f = 58 * np.exp(-t * 0.6) + 24
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.4)
    n = np.diff(rng.standard_normal(len(t)), prepend=0) * np.exp(-t * 5)
    return (boom * 1.1 + n * 0.5) * big


def crash():
    t = tt(2.2); n = np.diff(np.diff(rng.standard_normal(len(t)), prepend=0), prepend=0)
    return n * np.exp(-t * 2.2) * 0.22


def click():
    t = tt(0.09)
    return (np.sin(2 * np.pi * 2300 * t) + 0.6 * np.sin(2 * np.pi * 3450 * t)) * np.exp(-t * 60) * 0.5 + rng.standard_normal(len(t)) * np.exp(-t * 200) * 0.3


def tick():
    t = tt(0.04)
    return np.diff(rng.standard_normal(len(t)), prepend=0) * np.exp(-t * 160) * 0.35


# ---------- arrangement ----------
PROG = [(45, [57, 60, 64]), (41, [57, 60, 65]), (48, [55, 60, 64]), (43, [55, 59, 62])]  # Am F C G
ARP = [0, 1, 2, 1, 0, 2, 1, 2]
full = lambda t: (4 <= t < 24) or (31 <= t < 39)
groove = lambda t: (16 <= t < 24) or (31 <= t < 39)

for bar in range(int(DUR / 2)):
    t0 = bar * 2.0; root, ch = PROG[bar % 4]
    if t0 + 0.6 >= DUR: break
    dark = t0 < 4 or 24 <= t0 < 28 or t0 >= 41
    d = min(2.6, DUR - t0)
    g = 0.55 if dark else 0.42
    if t0 >= 41: g *= max(0.0, 1 - (t0 - 41) / 4)
    add(pad(ch, d, 4 if dark else 12), t0, g, 0.0, 0.55)
    # bass
    if full(t0):
        for k in range(16 if t0 >= 16 else 8):
            step = 0.125 if t0 >= 16 else 0.25; tk = t0 + k * step
            if t0 < 16 and k % 2 == 1: m = root + 12
            else: m = root if k % 4 != 3 else root + 7
            add(bass(m, step * 0.95), tk, 0.42 if t0 >= 16 else 0.48)
    elif 24 <= t0 < 31:
        add(bass(root, 1.9) * 0.8, t0, 0.42)
    # arp
    if (10 <= t0 < 24) or (24 <= t0 < 31) or (31 <= t0 < 44):
        quiet = 0.45 if 24 <= t0 < 31 else (max(0.0, 1 - (t0 - 39) / 5) if t0 >= 39 else 1.0)
        for k in range(16):
            m = ch[ARP[k % 8]] + 12 + (12 if k % 8 >= 6 else 0)
            for echo in range(3):
                add(pluck(m, harm=3 if 24 <= t0 < 31 else 7), t0 + k * 0.125 + echo * 0.375, 0.16 * quiet * (0.38 ** echo), (-0.5, 0.5, -0.2)[echo], 0.35)

for b in range(int(DUR / BEAT)):
    tb = b * BEAT
    if full(tb):
        add(kick(), tb, 0.95)
        add(hat(), tb + 0.25, 0.55, 0.3)
        if groove(tb):
            add(hat(0.03), tb + 0.125, 0.3, -0.3); add(hat(0.03), tb + 0.375, 0.3, -0.3)
            if b % 2 == 1: add(clap(), tb, 0.65, 0.0, 0.4)

# snare roll into the Index drop
for k in range(24):
    tr = 29.0 + sum(0.125 if j < 12 else 0.0625 for j in range(k))
    if tr < 31: add(clap(), tr, 0.15 + 0.45 * (tr - 29) / 2, 0.0, 0.3)

# risers, whooshes, impacts
add(riser(2.0), 0.0, 0.4, 0, 0.3)
add(riser(1.6), 14.4, 0.35, 0, 0.3)
add(riser(2.8), 28.2, 0.42, 0, 0.3)
add(riser(1.4), 37.6, 0.5, 0, 0.3)
for (a, d) in [(3.0, 0.9), (9.7, 0.8), (15.6, 0.7), (30.4, 0.7), (38.3, 0.8)]:
    add(whoosh(d), a, 0.45, 0, 0.4)
for (tm, g) in [(2.0, 1.0), (39.0, 1.0), (31.0, 0.6), (20.14, 0.5), (6.0, 0.4), (16.0, 0.35)]:
    add(impact(g), tm, 0.42, 0, 0.45)
for tm in [4.0, 10.0, 16.0, 20.14, 31.0, 39.0]:
    add(crash(), tm, 0.55, 0.2, 0.4)
add(click(), 21.31, 0.9, 0, 0.3)  # padlock snaps
for i, m in enumerate([81, 84, 88, 93]):  # coins snap into the row
    add(bell(m, 1.2), 12.7 + i * 0.08 * 1.0, 0.22, (-0.6, -0.2, 0.2, 0.6)[i], 0.5)
add(bell(81, 2.0), 28.05, 0.3, 0, 0.6)  # TGE unlock
for i in range(15):  # url typing
    add(tick(), 41.4 + i * (1.2 / 15), 0.5, 0.1, 0.1)
add(bell(69, 3.5), 39.0, 0.35, 0, 0.6)

# ---------- reverb (FFT convolution) ----------
def ir(seed):
    r = np.random.default_rng(seed); t = tt(2.4)
    return r.standard_normal(len(t)) * np.exp(-t / 0.55) * 0.08


def conv(x, h):
    n = 1 << int(np.ceil(np.log2(len(x) + len(h))))
    return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(h, n), n)[: len(x)]


L += conv(send[0], ir(1)); Rch += conv(send[1], ir(2))

# sidechain duck on everything but drums is approximated by ducking the whole mix lightly on kicks
duck = np.ones(N); t = tt(0.3); shape = 1 - 0.28 * np.exp(-t * 14)
for b in range(int(DUR / BEAT)):
    tb = b * BEAT
    if full(tb):
        i0 = int(tb * SR); seg = shape[: N - i0]; duck[i0:i0 + len(seg)] *= seg
L *= duck; Rch *= duck

# master: fade-out, soft clip, normalise
fade = np.ones(N); fo = int(2.5 * SR); fade[-fo:] = np.linspace(1, 0, fo) ** 1.5
mix = np.stack([L, Rch]) * fade
mix = np.tanh(mix / np.max(np.abs(mix)) * 1.6)
mix = mix / np.max(np.abs(mix)) * 0.89
pcm = (mix.T * 32767).astype("<i2")
with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print("wrote", sys.argv[1], pcm.shape[0] / SR, "s")
