"use client";
import { useQuery, type UseQueryOptions } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { ...(init?.json !== undefined ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  let body: { ok: boolean; data?: T; error?: { code: string; message: string; details?: unknown } };
  try {
    body = await res.json();
  } catch {
    throw new ApiError(res.status, "BAD_RESPONSE", `Unexpected response (${res.status})`);
  }
  if (!body.ok) throw new ApiError(res.status, body.error?.code ?? "ERROR", body.error?.message ?? "Request failed", body.error?.details);
  return body.data as T;
}

export function useApi<T>(key: unknown[], path: string | null, opts?: Omit<UseQueryOptions<T, ApiError>, "queryKey" | "queryFn">) {
  return useQuery<T, ApiError>({ queryKey: key, queryFn: () => api<T>(path!), enabled: path !== null && (opts?.enabled ?? true), ...opts });
}
