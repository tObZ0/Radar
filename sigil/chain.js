// Read-only view of mainnet from a mempool.space-compatible API: block tip and
// the "half hour" fee rate. Refreshed in the background; reads are synchronous.
import { estimateHeight } from './public/lib/runes.js';

export class MempoolChain {
  constructor({ url = 'https://mempool.space/api', every = 30000 } = {}) {
    Object.assign(this, { url, name: 'mempool', height: estimateHeight(), fee: 10, ok: false });
    this.timer = setInterval(() => this.refresh(), every);
    this.timer.unref?.();
  }
  async refresh() {
    try {
      const [h, f] = await Promise.all([
        fetch(`${this.url}/blocks/tip/height`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status)))),
        fetch(`${this.url}/v1/fees/recommended`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
      ]);
      if (/^\d+$/.test(h.trim())) this.height = Number(h);
      if (Number.isFinite(f.halfHourFee)) this.fee = f.halfHourFee;
      this.ok = true;
      this.at = Date.now();
    } catch (e) {
      if (this.ok !== false) console.warn(`chain: ${this.url} unreachable (${e.message}); using last known values`);
      this.ok = false;
    }
    return this;
  }
  tip() { return this.height; }
  feeRate() { return this.fee; }
}
