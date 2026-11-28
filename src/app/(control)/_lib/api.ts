"use client";

// The control room is a client app, so it can't embed a secret. Instead the
// operator enters the key once; it's kept in localStorage and sent as
// `x-regie-key` on every call. A 401 clears it so the next call re-prompts.
const KEY = "regie_key";

function ensureKey(): string {
  if (typeof window === "undefined") return "";
  let k = localStorage.getItem(KEY) ?? "";
  if (!k) {
    k = window.prompt("Regiekamer-sleutel (REGIE_API_SECRET):") ?? "";
    if (k) localStorage.setItem(KEY, k);
  }
  return k;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const key = ensureKey();
  const res = await fetch(input, {
    ...init,
    headers: { ...(init.headers ?? {}), "x-regie-key": key },
  });
  if (res.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem(KEY); // wrong/expired key → re-prompt next time
  }
  return res;
}
