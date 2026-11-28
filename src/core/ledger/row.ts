import { OPTIONAL_COLUMNS } from "./hash";
import type { LedgerEntry } from "./types";

/**
 * A ledger row as Postgres/PostgREST returns it, back to the entry the core hashed (spec 4.1):
 * null optional columns become absent, the timestamp becomes ISO-8601 UTC (`Z`), bigint seq a
 * number, and a missing `hash_v` means an entry written before Phase 3 (v1).
 */
export function rowToEntry(row: Record<string, unknown>): LedgerEntry {
  const e: Record<string, unknown> = { ...row };
  for (const k of OPTIONAL_COLUMNS) if (e[k] === null || e[k] === undefined) delete e[k];
  e.seq = Number(e.seq);
  e.ts = new Date(String(e.ts)).toISOString();
  e.subject_ref = e.subject_ref ?? {};
  e.hash_v = e.hash_v == null ? 1 : Number(e.hash_v);
  return e as unknown as LedgerEntry;
}
