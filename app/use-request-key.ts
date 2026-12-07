"use client";

import { useRef } from "react";

export function useRequestKey(storageKey: string) {
  const pending = useRef<{ payload: string; key: string } | null>(null);

  async function getKey(payload: string) {
    if (pending.current?.payload === payload) return pending.current.key;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    let key = crypto.randomUUID() as string;
    try {
      const stored = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      if (stored?.hash === hash && typeof stored.key === "string") key = stored.key;
      sessionStorage.setItem(storageKey, JSON.stringify({ hash, key }));
    } catch { /* In-memory retries remain available when browser storage is disabled. */ }
    pending.current = { payload, key };
    return key;
  }

  function clear() {
    pending.current = null;
    try { sessionStorage.removeItem(storageKey); } catch { /* Browser storage may be disabled. */ }
  }

  return { getKey, clear };
}
