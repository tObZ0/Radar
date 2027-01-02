/** Counts requests per visitor in fixed windows, in memory. Right for one server, which is what fly.toml runs. */
export class Limiter {
  private counts = new Map<string, { used: number; ends: number }>();
  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}
  /** Seconds to wait, or 0 if the request may go ahead. */
  take(who: string, now = Date.now()): number {
    if (this.counts.size > 20_000)
      for (const [k, c] of this.counts) if (c.ends <= now) this.counts.delete(k);
    let c = this.counts.get(who);
    if (!c || c.ends <= now) this.counts.set(who, (c = { used: 0, ends: now + this.windowMs }));
    return ++c.used > this.max ? Math.ceil((c.ends - now) / 1000) : 0;
  }
}

/** An IPv6 visitor usually holds a whole /64, so it counts as one. */
export const visitor = (ip: string) => (ip.includes(':') ? ip.split('::')[0]!.split(':').slice(0, 4).join(':') : ip);
