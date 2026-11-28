import { makeLedger, verifyEntries } from "@/core/ledger/ledger";
import { entryHash } from "@/core/ledger/hash";
import { rowToEntry } from "@/core/ledger/row";
import type { LedgerEntry } from "@/core/ledger/types";
import { describe, expect, test } from "vitest";

// Phase 3 (spec 4.1): integrity that survives the database. Rows come back from Postgres
// through PostgREST with `null` for absent columns, `+00:00` timestamps, and jsonb without
// undefined keys; the chain must still verify, and every kind of tampering must show.

const base = { subject_ref: {}, input_digest: "d", output: { text: "hallo", provider_ref: undefined } } as const;

/** What Supabase hands back for a stored entry. */
function asPostgrestRow(e: LedgerEntry): Record<string, unknown> {
  const row: Record<string, unknown> = JSON.parse(JSON.stringify(e));
  for (const k of ["rationale", "confidence", "model_used", "human_id"]) if (!(k in row)) row[k] = null;
  row.ts = (e.ts as string).replace("Z", "+00:00");
  return row;
}

async function chain(n = 4) {
  const { db, ledger } = makeLedger();
  for (let i = 0; i < n; i++) {
    await ledger.append(db, {
      tenant_id: "t1", actor: i % 2 ? "ai_brain" : "system", action_type: i % 2 ? "decide" : "observe", ...base,
      ...(i === 1 ? { rationale: "omdat", confidence: 0.85, model_used: "m" } : {}),
    });
  }
  return (await db.allForTenant("t1")).sort((a, b) => a.seq - b.seq);
}

const roundTrip = (es: LedgerEntry[]) => es.map((e) => rowToEntry(asPostgrestRow(e)));

describe("hash v2 survives a database round trip", () => {
  test("new entries are v2 and verify after coming back from Postgres", async () => {
    const es = await chain();
    expect(es.every((e) => e.hash_v === 2)).toBe(true);
    expect(verifyEntries(roundTrip(es))).toMatchObject({ ok: true, legacy: { total: 0, verified: 0 } });
  });

  test("rowToEntry maps nulls to absent fields and timestamps to ISO Z", () => {
    const e = rowToEntry({ seq: "3", id: "x", tenant_id: "t", ts: "2026-11-22T10:00:00.123+00:00", actor: "system", action_type: "observe",
      subject_ref: null, input_digest: "d", output: {}, rationale: null, confidence: null, model_used: null, human_id: null,
      prev_hash: "p", hash: "h", hash_v: null });
    expect(e).toEqual({ seq: 3, id: "x", tenant_id: "t", ts: "2026-11-22T10:00:00.123Z", actor: "system", action_type: "observe",
      subject_ref: {}, input_digest: "d", output: {}, prev_hash: "p", hash: "h", hash_v: 1 });
  });
});

describe("every kind of tampering shows", () => {
  test("a modified entry", async () => {
    const es = roundTrip(await chain());
    es[2] = { ...es[2], output: { text: "anders" } };
    expect(verifyEntries(es)).toMatchObject({ ok: false, brokenAtSeq: 3, reason: "hash" });
  });

  test("a deleted entry", async () => {
    const es = roundTrip(await chain());
    expect(verifyEntries([es[0], es[2], es[3]])).toMatchObject({ ok: false, brokenAtSeq: 3, reason: "seq" });
  });

  test("an inserted entry", async () => {
    const es = roundTrip(await chain());
    const forged = { ...es[1], seq: 3, id: "forged" };
    const shifted = es.slice(2).map((e) => ({ ...e, seq: e.seq + 1 }));
    expect(verifyEntries([es[0], es[1], forged, ...shifted])).toMatchObject({ ok: false, brokenAtSeq: 3 });
  });

  test("two entries swapped", async () => {
    const es = roundTrip(await chain());
    const swapped = [es[0], { ...es[2], seq: 2 }, { ...es[1], seq: 3 }, es[3]];
    expect(verifyEntries(swapped)).toMatchObject({ ok: false, brokenAtSeq: 2 });
  });

  test("a v2 entry relabelled v1 after the legacy boundary (no downgrade)", async () => {
    const es = roundTrip(await chain());
    es[2] = { ...es[2], hash_v: 1 };
    expect(verifyEntries(es)).toMatchObject({ ok: false, brokenAtSeq: 3, reason: "downgrade" });
    // even the first entry of a new chain cannot hide behind "legacy"
    const fresh = roundTrip(await chain());
    fresh[0] = { ...fresh[0], hash_v: 1, output: { text: "anders" } };
    expect(verifyEntries(fresh)).toMatchObject({ ok: false, brokenAtSeq: 1, reason: "downgrade" });
  });

  test("an unknown hash version", async () => {
    const es = roundTrip(await chain());
    es[1] = { ...es[1], hash_v: 3 as never };
    expect(verifyEntries(es)).toMatchObject({ ok: false, brokenAtSeq: 2, reason: "version" });
  });
});

describe("legacy v1 entries (before Phase 3)", () => {
  /** A v1 entry exactly as the old append wrote it: optional keys present as undefined, ts in Z. */
  function v1Chain(n: number): LedgerEntry[] {
    const out: LedgerEntry[] = [];
    let prev = "0".repeat(64);
    for (let seq = 1; seq <= n; seq++) {
      const draft = { seq, id: `id${seq}`, tenant_id: "t1", ts: `2026-07-0${seq}T10:00:00.000Z`, actor: "system" as const,
        action_type: "observe" as const, subject_ref: { ledger_seq: seq - 1 }, input_digest: "d", output: { n: seq },
        rationale: undefined, confidence: undefined, model_used: undefined, human_id: undefined, prev_hash: prev };
      const hash = entryHash(draft, prev);
      out.push({ ...draft, hash });
      prev = hash;
    }
    return out;
  }

  test("verify as legacy inside the boundary, links and order still checked", () => {
    const es = v1Chain(3).map((e) => rowToEntry(asPostgrestRow(e)));
    expect(es.every((e) => e.hash_v === 1)).toBe(true);
    expect(verifyEntries(es, { legacyUntilSeq: 3 })).toMatchObject({ ok: true, legacy: { total: 3, verified: 3 } });
    expect(verifyEntries([es[0], es[2]], { legacyUntilSeq: 3 })).toMatchObject({ ok: false, brokenAtSeq: 3, reason: "seq" });
  });

  test("a changed legacy entry counts as unverified, not as verified", () => {
    const es = v1Chain(3).map((e) => rowToEntry(asPostgrestRow(e)));
    es[1] = { ...es[1], output: { n: 99 } };
    expect(verifyEntries(es, { legacyUntilSeq: 3 })).toMatchObject({ ok: true, legacy: { total: 3, verified: 2 } });
  });

  test("a v2 chain continues a legacy chain", async () => {
    const legacy = v1Chain(2);
    const { db, ledger } = makeLedger();
    for (const e of legacy) await db.insert(e);
    await ledger.append(db, { tenant_id: "t1", actor: "system", action_type: "observe", ...base });
    const es = roundTrip((await db.allForTenant("t1")).sort((a, b) => a.seq - b.seq));
    expect(es.map((e) => e.hash_v)).toEqual([1, 1, 2]);
    expect(verifyEntries(es, { legacyUntilSeq: 2 })).toMatchObject({ ok: true, legacy: { total: 2, verified: 2 } });
  });
});
