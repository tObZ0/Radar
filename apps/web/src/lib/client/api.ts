"use client";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export type Measured<T> = { available: true; value: T; source: string } | { available: false; reason: string };

export interface ApiOk<T> {
  ok: true;
  data: T;
  meta?: Record<string, unknown> & { cursor?: string | null; source?: string };
}

async function request<T>(method: string, path: string, body?: unknown): Promise<ApiOk<T>> {
  let res: Response;
  try {
    res = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK", "Network error — could not reach RADAR API");
  }
  let json: { ok: boolean; data?: T; meta?: ApiOk<T>["meta"]; error?: { code: string; message: string } };
  try {
    json = await res.json();
  } catch {
    throw new ApiError(res.status, "BAD_RESPONSE", `Unexpected response (${res.status})`);
  }
  if (!json.ok) throw new ApiError(res.status, json.error?.code ?? "ERROR", json.error?.message ?? "Request failed");
  return { ok: true, data: json.data as T, meta: json.meta };
}

export const api = {
  get: <T>(p: string) => request<T>("GET", p),
  post: <T>(p: string, b?: unknown) => request<T>("POST", p, b ?? {}),
  patch: <T>(p: string, b: unknown) => request<T>("PATCH", p, b),
  del: <T>(p: string) => request<T>("DELETE", p),
};

export const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const e = Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? "?" + new URLSearchParams(e.map(([k, v]) => [k, String(v)])).toString() : "";
};
