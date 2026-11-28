// Deterministic JSON serialization with sorted keys, so hashes are stable
// regardless of key insertion order. Used as the input to the ledger hash chain.
// v1 (entries before Phase 3): an undefined value is written as the bare text
// `undefined`, which a database round trip cannot reproduce. Kept as-is so old
// entries still verify.
export function canonical(obj: unknown): string {
  if (obj === null || typeof obj !== "object") return JSON.stringify(obj);
  if (Array.isArray(obj)) return "[" + obj.map(canonical).join(",") + "]";
  const rec = obj as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical(rec[k])).join(",") + "}";
}

// v2 (Phase 3, spec 4.1): round-trip safe. Keys holding `undefined` are dropped at
// every depth (as jsonb drops them), an undefined array item becomes null (as JSON
// does), and null stays null.
export function canonicalV2(obj: unknown): string {
  if (obj === undefined) return "null";
  if (obj === null || typeof obj !== "object") return JSON.stringify(obj);
  if (Array.isArray(obj)) return "[" + obj.map(canonicalV2).join(",") + "]";
  const rec = obj as Record<string, unknown>;
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalV2(rec[k])).join(",") + "}";
}
