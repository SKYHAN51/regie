import { randomUUID } from "node:crypto";
import { entryHash, entryHashV2, GENESIS_HASH } from "./hash";
import type { LedgerEntry, NewLedgerEntry } from "./types";

/**
 * LedgerDB is the minimal storage surface the ledger operations need.
 * The in-memory implementation (below) backs tests; a Supabase-backed
 * adapter with the SAME interface backs production (added when wiring
 * endpoints). Keeping the ledger operations db-agnostic means the
 * integrity logic is tested once and reused everywhere.
 */
export interface LedgerDB {
  lastForTenant(tenant_id: string): Promise<LedgerEntry | null>;
  insert(entry: LedgerEntry): Promise<void>;
  allForTenant(tenant_id: string): Promise<LedgerEntry[]>;
  /** The last seq written in the v1 format for this tenant (0 = none); recorded once by migration 0008. */
  legacyUntilSeq?(tenant_id: string): Promise<number>;
}

/** The strip used both when hashing on append and when re-hashing on verify. */
function entryWithoutHash(e: LedgerEntry): Omit<LedgerEntry, "hash"> {
  const { hash: _omit, ...rest } = e;
  void _omit;
  return rest;
}

/** A v1 entry as the old append built it: every optional key present (undefined when absent), no hash_v. */
function v1Draft(e: LedgerEntry): object {
  return {
    seq: e.seq, id: e.id, tenant_id: e.tenant_id, ts: new Date(e.ts).toISOString(), actor: e.actor,
    action_type: e.action_type, subject_ref: e.subject_ref, input_digest: e.input_digest, output: e.output,
    rationale: e.rationale, confidence: e.confidence, model_used: e.model_used, human_id: e.human_id,
    prev_hash: e.prev_hash,
  };
}

export type VerifyReason = "seq" | "link" | "hash" | "downgrade" | "version";
export interface VerifyResult {
  ok: boolean;
  brokenAtSeq?: number;
  reason?: VerifyReason;
  /** v1 entries inside the legacy boundary: their links are checked, their content hash only best-effort. */
  legacy: { total: number; verified: number };
}

/**
 * Pure chain verification over a set of entries (no DB). Walks by seq, checking
 * contiguity, the prev_hash link, and the recomputed hash. Usable client-side
 * so the control room can prove tamper-evidence from what /api/ledger returned.
 * Phase 3 (spec 4.1): v2 entries verify exactly; a v1 entry is only legitimate up to
 * `legacyUntilSeq` (recorded when v2 began), so an edited entry cannot hide behind "legacy".
 */
export function verifyEntries(input: LedgerEntry[], opts: { legacyUntilSeq?: number } = {}): VerifyResult {
  const legacyUntil = opts.legacyUntilSeq ?? 0;
  const entries = [...input].sort((a, b) => a.seq - b.seq);
  const legacy = { total: 0, verified: 0 };
  const broken = (e: LedgerEntry, reason: VerifyReason): VerifyResult => ({ ok: false, brokenAtSeq: e.seq, reason, legacy });
  let expectedSeq = 1;
  let prev = GENESIS_HASH;
  for (const e of entries) {
    if (e.seq !== expectedSeq) return broken(e, "seq");
    if (e.prev_hash !== prev) return broken(e, "link");
    const v = e.hash_v ?? 1;
    if (v === 2) {
      if (entryHashV2(entryWithoutHash(e), e.prev_hash) !== e.hash) return broken(e, "hash");
    } else if (v === 1) {
      if (e.seq > legacyUntil) return broken(e, "downgrade");
      legacy.total += 1;
      if (entryHash(v1Draft(e), e.prev_hash) === e.hash) legacy.verified += 1;
    } else {
      return broken(e, "version");
    }
    prev = e.hash;
    expectedSeq += 1;
  }
  return { ok: true, legacy };
}

export const ledger = {
  async append(db: LedgerDB, input: NewLedgerEntry): Promise<LedgerEntry> {
    const entry = await ledger.prepare(db, input);
    await db.insert(entry);
    return entry;
  },

  /** The next hash-chained entry, computed but not stored (Phase 3: for writes that must commit together). */
  async prepare(db: LedgerDB, input: NewLedgerEntry): Promise<LedgerEntry> {
    const last = await db.lastForTenant(input.tenant_id);
    const seq = (last?.seq ?? 0) + 1;
    const prev_hash = last?.hash ?? GENESIS_HASH;
    const draft: Omit<LedgerEntry, "hash"> = {
      seq,
      id: randomUUID(),
      tenant_id: input.tenant_id,
      ts: new Date().toISOString(),
      actor: input.actor,
      action_type: input.action_type,
      subject_ref: input.subject_ref,
      input_digest: input.input_digest,
      output: input.output,
      rationale: input.rationale,
      confidence: input.confidence,
      model_used: input.model_used,
      human_id: input.human_id,
      prev_hash,
      hash_v: 2,
    };
    const hash = entryHashV2(draft, prev_hash);
    return { ...draft, hash };
  },

  async verifyChain(db: LedgerDB, tenant_id: string): Promise<VerifyResult> {
    const legacyUntilSeq = (await db.legacyUntilSeq?.(tenant_id)) ?? 0;
    return verifyEntries(await db.allForTenant(tenant_id), { legacyUntilSeq });
  },

  async getForTenant(db: LedgerDB, tenant_id: string): Promise<LedgerEntry[]> {
    return (await db.allForTenant(tenant_id)).sort((a, b) => a.seq - b.seq);
  },
};

/** In-memory ledger + db for tests. `_tamper` mutates a stored row like an attacker. */
export function makeLedger() {
  const rows: LedgerEntry[] = [];
  const db: LedgerDB & { _tamper: (tenant_id: string, seq: number, patch: Partial<LedgerEntry>) => void } = {
    async lastForTenant(tenant_id) {
      const t = rows.filter((r) => r.tenant_id === tenant_id);
      return t.length ? t.reduce((a, b) => (a.seq > b.seq ? a : b)) : null;
    },
    async insert(entry) {
      rows.push(structuredClone(entry));
    },
    async allForTenant(tenant_id) {
      return rows.filter((r) => r.tenant_id === tenant_id).map((r) => structuredClone(r));
    },
    _tamper(tenant_id, seq, patch) {
      const row = rows.find((r) => r.tenant_id === tenant_id && r.seq === seq);
      if (row) Object.assign(row, patch);
    },
  };
  return { db, ledger };
}
