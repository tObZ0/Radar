'use client';
import { fromBase58, type SearchResult } from '@sealpad/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SearchJob, SearchMessage } from './search-worker';

export interface SearchState {
  running: boolean;
  keys: number;
  seconds: number;
  error?: string;
}
const IDLE: SearchState = { running: false, keys: 0, seconds: 0 };

export function useSearch(onFound: (r: SearchResult) => void) {
  const workers = useRef<Worker[]>([]);
  const [state, setState] = useState(IDLE);
  const found = useRef(onFound);
  found.current = onFound;

  const stop = useCallback(() => {
    workers.current.forEach((w) => w.terminate());
    workers.current = [];
    setState((s) => ({ ...s, running: false }));
  }, []);
  useEffect(() => stop, [stop]);

  const start = useCallback(
    async (point: string, suffix: string, threads: number) => {
      stop();
      setState({ ...IDLE, running: true });
      const fail = (error: string) => {
        stop();
        setState((s) => ({ ...s, error }));
      };
      try {
        const res = await fetch('/sealpad-grind.wasm');
        if (!res.ok) throw new Error('The search program could not be loaded.');
        const module = await WebAssembly.compile(await res.arrayBuffer());
        const began = performance.now();
        workers.current = Array.from({ length: threads }, () => {
          const w = new Worker(new URL('./search-worker.ts', import.meta.url), { type: 'module' });
          w.onerror = () => fail('The search stopped unexpectedly. Start it again.');
          w.onmessage = ({ data }: MessageEvent<SearchMessage>) => {
            // Messages already queued from a stopped search are ignored.
            if (!workers.current.includes(w)) return;
            if (data.type === 'progress')
              setState((s) => ({ ...s, keys: s.keys + data.keys, seconds: (performance.now() - began) / 1000 }));
            else if (data.type === 'found') {
              stop();
              found.current(data);
            } else fail(data.message);
          };
          w.postMessage({ module, point: fromBase58(point), suffix } satisfies SearchJob);
          return w;
        });
      } catch (e) {
        fail((e as Error).message);
      }
    },
    [stop],
  );
  return { state, start, stop };
}
