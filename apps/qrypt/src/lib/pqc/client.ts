import type { AlgorithmId } from "./algorithms";
import type { KeyPair } from "./engine";
import { QryptError } from "./errors";
import type { WorkerRequest, WorkerResponse } from "./pqc.worker";

/** Runs the engine in a Web Worker so that slow SLH-DSA operations never freeze the page. */
export interface Timed<T> {
  result: T;
  ms: number;
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: Timed<never>) => void; reject: (e: Error) => void }>();

function failAll() {
  worker?.terminate();
  worker = null;
  for (const { reject } of pending.values()) {
    reject(new QryptError("WORKER_FAILED", "The cryptography worker could not run in this browser. Reload the page and try again."));
  }
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./pqc.worker.ts", import.meta.url), { type: "module", name: "qrypt-pqc" });
  worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.ok) job.resolve({ result: data.result as never, ms: data.ms });
    else job.reject(new QryptError(data.code, data.message));
  };
  worker.onerror = failAll;
  worker.onmessageerror = failAll;
  return worker;
}

function call<T>(op: WorkerRequest["op"], ...args: unknown[]): Promise<Timed<T>> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, op, args } satisfies WorkerRequest);
  });
}

export const pqc = {
  generate: (algorithm: AlgorithmId) => call<KeyPair>("generate", algorithm),
  publicKeyOf: (algorithm: AlgorithmId, secretKey: Uint8Array) => call<Uint8Array>("publicKeyOf", algorithm, secretKey),
  sign: (algorithm: AlgorithmId, secretKey: Uint8Array, payload: Uint8Array) => call<Uint8Array>("sign", algorithm, secretKey, payload),
  verify: (algorithm: AlgorithmId, publicKey: Uint8Array, payload: Uint8Array, signature: Uint8Array) =>
    call<boolean>("verify", algorithm, publicKey, payload, signature),
};
