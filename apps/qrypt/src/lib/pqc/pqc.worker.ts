import { engine } from "./engine";
import { QryptError } from "./errors";

export interface WorkerRequest {
  id: number;
  op: keyof typeof engine;
  args: unknown[];
}
export type WorkerResponse =
  | { id: number; ok: true; result: unknown; ms: number }
  | { id: number; ok: false; code: string; message: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

scope.onmessage = ({ data: { id, op, args } }) => {
  try {
    const started = performance.now();
    const result = (engine[op] as (...a: unknown[]) => unknown)(...args);
    scope.postMessage({ id, ok: true, result, ms: performance.now() - started });
  } catch (e) {
    // Only deliberate messages leave the worker, never arbitrary exception text.
    const known = e instanceof QryptError;
    scope.postMessage({ id, ok: false, code: known ? e.code : "INTERNAL", message: known ? e.message : "The cryptographic operation failed unexpectedly." });
  } finally {
    // The worker's copies of keys are wiped once the operation is over.
    if (op === "sign") (args[1] as Uint8Array).fill(0);
    if (op === "publicKeyOf") (args[1] as Uint8Array).fill(0);
  }
};
