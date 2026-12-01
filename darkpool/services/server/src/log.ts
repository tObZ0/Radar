/** Structured JSON logs. Never log envelope contents, IP addresses or order plaintext. */
export function log(service: string) {
  const emit = (level: string, msg: string, extra?: Record<string, unknown>) =>
    console.log(JSON.stringify({ t: new Date().toISOString(), level, service, msg, ...extra }, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  return {
    info: (m: string, e?: Record<string, unknown>) => emit("info", m, e),
    warn: (m: string, e?: Record<string, unknown>) => emit("warn", m, e),
    error: (m: string, e?: Record<string, unknown>) => emit("error", m, e),
  };
}

export const jsonBig = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));
