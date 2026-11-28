import { createHash } from "node:crypto";
import { canonical, canonicalV2 } from "./canonical";

// The genesis link for the first entry in each tenant's chain.
export const GENESIS_HASH = "0".repeat(64);

// v1: hash = sha256(canonical(entry_without_hash) + prevHash) — spec §4.4. Entries before Phase 3.
export function entryHash(entryWithoutHash: object, prevHash: string): string {
  return createHash("sha256").update(canonical(entryWithoutHash) + prevHash).digest("hex");
}

/** The optional columns: a database hands them back as null when absent. */
export const OPTIONAL_COLUMNS = ["rationale", "confidence", "model_used", "human_id"] as const;

// v2 (Phase 3, spec 4.1): the same chain over a form that survives Postgres. Absent and null optional
// columns hash alike, and `ts` is hashed as ISO-8601 UTC with milliseconds whatever offset it came back in.
export function entryHashV2(entryWithoutHash: object, prevHash: string): string {
  const e: Record<string, unknown> = { ...entryWithoutHash };
  for (const k of OPTIONAL_COLUMNS) if (e[k] === null) delete e[k];
  if (typeof e.ts === "string") e.ts = new Date(e.ts).toISOString();
  return createHash("sha256").update(canonicalV2(e) + prevHash).digest("hex");
}

// sha256 of the canonical form of any input — used for ledger input_digest.
export function digest(input: unknown): string {
  return createHash("sha256").update(canonical(input)).digest("hex");
}
