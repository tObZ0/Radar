/// <reference lib="webworker" />
// Searches from a public point only. It never receives a secret.
interface Grind {
  memory: WebAssembly.Memory;
  io_ptr(): number;
  init(suffixLength: number): number;
  run(batches: number): number;
  keys_per_batch(): number;
}
export interface SearchJob {
  module: WebAssembly.Module;
  point: Uint8Array;
  suffix: string;
}
export type SearchMessage =
  | { type: 'progress'; keys: number }
  | { type: 'found'; offset: Uint8Array; negate: boolean }
  | { type: 'error'; message: string };

const post = (m: SearchMessage) => self.postMessage(m);

self.onmessage = async ({ data }: MessageEvent<SearchJob>) => {
  try {
    const grind = (await WebAssembly.instantiate(data.module)).exports as unknown as Grind;
    const io = () => new Uint8Array(grind.memory.buffer, grind.io_ptr(), 72);
    io().set(data.point, 0);
    io().set(crypto.getRandomValues(new Uint8Array(32)), 32);
    io().set(new TextEncoder().encode(data.suffix), 64);
    if (!grind.init(data.suffix.length)) throw new Error('The search could not start.');
    const perBatch = grind.keys_per_batch();
    let batches = 64;
    for (;;) {
      const began = performance.now();
      const status = grind.run(batches);
      if (status === 1) {
        const out = io();
        return post({ type: 'found', offset: out.slice(0, 32), negate: out[64] === 1 });
      }
      post({ type: 'progress', keys: batches * perBatch });
      // Aim for about half a second between reports.
      const took = performance.now() - began;
      batches = Math.max(16, Math.min(20_000, Math.round((batches * 500) / Math.max(took, 1))));
    }
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
