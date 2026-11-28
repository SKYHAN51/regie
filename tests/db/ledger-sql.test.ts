// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, test } from "vitest";
import { digest, entryHash } from "@/core/ledger/hash";
import { ledger, verifyEntries, type LedgerDB } from "@/core/ledger/ledger";
import { rowToEntry } from "@/core/ledger/row";

// Phase 3 (spec section 5, SQL): the migrations against a real Postgres (PGlite, no Docker), and a full
// round trip through the same row mapping the Supabase adapter uses.

const DIR = "supabase/migrations";
const MIGRATIONS = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const DEMO = "a1c9f5e2-6b3d-4a2f-9d71-0f6b6a1e6001"; // seeded by 0007

/** Applies the migrations whose file name sorts in [from, to). */
async function migrate(pg: PGlite, from = "0000", to = "9999") {
  for (const f of MIGRATIONS.filter((m) => m >= from && m < to)) await pg.exec(readFileSync(join(DIR, f), "utf8"));
}

const insertRow = (pg: PGlite, e: object) =>
  pg.query("insert into ledger select * from jsonb_populate_record(null::ledger, $1::jsonb)", [JSON.stringify(e)]);

/** A LedgerDB over PGlite that hands rows back the way PostgREST does (row_to_json: +00:00, null). */
function pgLedger(pg: PGlite): LedgerDB {
  const rows = async (sql: string, args: unknown[]) =>
    (await pg.query<{ j: Record<string, unknown> }>(sql, args)).rows.map((r) => rowToEntry(r.j));
  return {
    async lastForTenant(t) {
      return (await rows("select row_to_json(l) j from ledger l where tenant_id = $1 order by seq desc limit 1", [t]))[0] ?? null;
    },
    async insert(e) {
      await insertRow(pg, e);
    },
    async allForTenant(t) {
      return rows("select row_to_json(l) j from ledger l where tenant_id = $1 order by seq", [t]);
    },
    async legacyUntilSeq(t) {
      const r = await pg.query<{ s: number }>("select legacy_until_seq::int s from ledger_epoch where tenant_id = $1", [t]);
      return r.rows[0]?.s ?? 0;
    },
  };
}

const base = { subject_ref: {}, input_digest: "d", output: { text: "hallo", provider_ref: undefined } } as const;

/** Supabase's API roles and its default grants: every new table and function is open to them unless revoked. */
async function supabaseRoles(pg: PGlite) {
  await pg.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
    end $$;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
}

async function fresh() {
  const pg = new PGlite();
  await pg.exec("set timezone = 'UTC'");
  await supabaseRoles(pg);
  await migrate(pg);
  return { pg, db: pgLedger(pg) };
}

/** A v1 row exactly as the code before Phase 3 wrote it. */
function v1Row(seq: number, prev: string) {
  const draft = { seq, id: `00000000-0000-4000-8000-00000000000${seq}`, tenant_id: DEMO, ts: `2026-07-0${seq}T10:00:00.000Z`,
    actor: "system", action_type: "observe", subject_ref: {}, input_digest: "d", output: { n: seq }, rationale: undefined,
    confidence: undefined, model_used: undefined, human_id: undefined, prev_hash: prev };
  return { ...draft, hash: entryHash(draft, prev) };
}

describe("migrations 0001-0008", () => {
  test("apply on an existing ledger: old rows stay v1, the boundary is recorded, and v2 continues the chain", async () => {
    const pg = new PGlite();
    await pg.exec("set timezone = 'UTC'");
    await migrate(pg, "0000", "0008");
    const a = v1Row(1, "0".repeat(64));
    const b = v1Row(2, a.hash);
    await insertRow(pg, a);
    await insertRow(pg, b);
    await migrate(pg, "0008");
    const db = pgLedger(pg);
    expect(await db.legacyUntilSeq!(DEMO)).toBe(2);
    await ledger.append(db, { tenant_id: DEMO, actor: "system", action_type: "observe", ...base });
    const es = await db.allForTenant(DEMO);
    expect(es.map((e) => e.hash_v)).toEqual([1, 1, 2]);
    expect(verifyEntries(es, { legacyUntilSeq: 2 })).toMatchObject({ ok: true, legacy: { total: 2, verified: 2 } });
  }, 60_000);
});

describe("the database refuses to rewrite history, loudly", () => {
  test("UPDATE, DELETE and TRUNCATE on the ledger raise", async () => {
    const { pg, db } = await fresh();
    await ledger.append(db, { tenant_id: DEMO, actor: "system", action_type: "observe", ...base });
    await expect(pg.query("update ledger set output = '{}'")).rejects.toThrow(/append-only: UPDATE/);
    await expect(pg.query("delete from ledger")).rejects.toThrow(/append-only: DELETE/);
    await expect(pg.query("truncate ledger")).rejects.toThrow(/append-only: TRUNCATE/);
    expect((await db.allForTenant(DEMO)).length).toBe(1);
  }, 60_000);

  test("a row changed behind the triggers' back is caught by the verifier on real rows", async () => {
    const { pg, db } = await fresh();
    for (let i = 0; i < 3; i++) await ledger.append(db, { tenant_id: DEMO, actor: "system", action_type: "observe", ...base });
    expect(await ledger.verifyChain(db, DEMO)).toMatchObject({ ok: true });
    await pg.exec("alter table ledger disable trigger ledger_no_update_delete");
    await pg.query(`update ledger set output = '{"text":"anders"}' where seq = 2`);
    expect(await ledger.verifyChain(db, DEMO)).toMatchObject({ ok: false, brokenAtSeq: 2, reason: "hash" });
    await pg.query("delete from ledger where seq = 2");
    expect(await ledger.verifyChain(db, DEMO)).toMatchObject({ ok: false, brokenAtSeq: 3, reason: "seq" });
  }, 60_000);
});

describe("one execute entry per intent", () => {
  test("a second execute for the same intent is refused by the index", async () => {
    const { db } = await fresh();
    const exec = { tenant_id: DEMO, actor: "n8n" as const, action_type: "execute" as const, subject_ref: { ledger_seq: 1 }, input_digest: "d", output: { ok: true } };
    await ledger.append(db, exec);
    await expect(ledger.append(db, exec)).rejects.toThrow(/ledger_one_execute_per_intent|duplicate key/);
  }, 60_000);
});

describe("halt_tenant: the halt and its record together, or neither", () => {
  async function haltEntry(db: LedgerDB, paused: boolean) {
    const last = await db.lastForTenant(DEMO);
    // the entry the app computes (same shape as ledger.append's draft)
    const scratch: LedgerDB = { ...db, insert: async () => {} };
    const e = await ledger.append(scratch, { tenant_id: DEMO, actor: "human", action_type: "state_change", subject_ref: {},
      input_digest: digest({ halt: paused }), output: { tenant_status: paused ? "paused" : "active" }, human_id: "operator" });
    expect(e.seq).toBe((last?.seq ?? 0) + 1);
    return e;
  }

  test("writes the status and the ledger entry", async () => {
    const { pg, db } = await fresh();
    const e = await haltEntry(db, true);
    await pg.query("select halt_tenant($1, 'paused', $2::jsonb)", [DEMO, JSON.stringify(e)]);
    expect((await pg.query<{ status: string }>("select status from tenant where id = $1", [DEMO])).rows[0].status).toBe("paused");
    expect(await ledger.verifyChain(db, DEMO)).toMatchObject({ ok: true });
  }, 60_000);

  test("a failing entry rolls the status back", async () => {
    const { pg, db } = await fresh();
    const e = await haltEntry(db, true);
    await insertRow(pg, e); // the seq is now taken, so the function's insert must fail
    await expect(pg.query("select halt_tenant($1, 'paused', $2::jsonb)", [DEMO, JSON.stringify(e)])).rejects.toThrow();
    expect((await pg.query<{ status: string }>("select status from tenant where id = $1", [DEMO])).rows[0].status).toBe("active");
  }, 60_000);

  test("refuses a bad status, a missing tenant and an entry for another tenant", async () => {
    const { pg, db } = await fresh();
    const e = await haltEntry(db, true);
    await expect(pg.query("select halt_tenant($1, 'gone', $2::jsonb)", [DEMO, JSON.stringify(e)])).rejects.toThrow(/invalid tenant status/);
    const other = "00000000-0000-4000-8000-0000000000ff";
    await expect(pg.query("select halt_tenant($1, 'paused', $2::jsonb)", [other, JSON.stringify(e)])).rejects.toThrow(/another tenant/);
    await expect(pg.query("select halt_tenant($1, 'paused', $2::jsonb)", [other, JSON.stringify({ ...e, tenant_id: other })])).rejects.toThrow(/not found/);
  }, 60_000);
});

// Supabase grants its public API roles (the anon key) EXECUTE on new functions and ALL on new tables.
// The pieces from 0008 are for the server's service role only.
describe("the anon key cannot reach the halt, the epoch or the tenant table", () => {
  test("anon and authenticated cannot call halt_tenant or close_legacy_epoch; service_role can", async () => {
    const { pg, db } = await fresh();
    const e = await ledger.prepare(db, { tenant_id: DEMO, actor: "human", action_type: "state_change", subject_ref: {},
      input_digest: digest({ halt: true }), output: { tenant_status: "paused" }, human_id: "operator" });
    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`set role ${role}`);
      await expect(pg.query("select halt_tenant($1, 'paused', $2::jsonb)", [DEMO, JSON.stringify(e)])).rejects.toThrow(/permission denied/);
      await expect(pg.query("select close_legacy_epoch()")).rejects.toThrow(/permission denied/);
      await pg.exec("reset role");
    }
    await pg.exec("set role service_role");
    await pg.query("select halt_tenant($1, 'paused', $2::jsonb)", [DEMO, JSON.stringify(e)]);
    await pg.exec("reset role");
    expect((await pg.query<{ status: string }>("select status from tenant where id = $1", [DEMO])).rows[0].status).toBe("paused");
  }, 60_000);

  test("anon reads no tenant or epoch row and cannot change a tenant's status", async () => {
    const { pg } = await fresh();
    await pg.exec("set role anon");
    expect((await pg.query("select * from tenant")).rows).toEqual([]);
    expect((await pg.query("select * from ledger_epoch")).rows).toEqual([]);
    await pg.query("update tenant set status = 'paused'");
    await pg.exec("reset role");
    expect((await pg.query<{ status: string }>("select status from tenant where id = $1", [DEMO])).rows[0].status).toBe("active");
  }, 60_000);
});
