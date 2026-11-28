// @vitest-environment node
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, test } from "vitest";
import { signCheckpoint, verifyAgainstCheckpoint, verifyCheckpointSignature } from "@/core/ledger/checkpoint";
import { entryHashV2, GENESIS_HASH } from "@/core/ledger/hash";
import { ledger, makeLedger, verifyEntries } from "@/core/ledger/ledger";
import type { LedgerEntry } from "@/core/ledger/types";

// Phase 3 (spec 4.6): a signed head. Someone with database access can rewrite the whole chain so that it
// verifies again, but not without contradicting a checkpoint that was saved earlier.

const pem = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return { priv: privateKey.export({ type: "pkcs8", format: "pem" }) as string, pub: publicKey.export({ type: "spki", format: "pem" }) as string };
};
const keys = pem();
const base = { subject_ref: {}, input_digest: "d", output: { text: "hallo" } } as const;

async function chain(n = 4): Promise<LedgerEntry[]> {
  const { db } = makeLedger();
  for (let i = 0; i < n; i++) await ledger.append(db, { tenant_id: "t1", actor: "system", action_type: "observe", ...base });
  return ledger.getForTenant(db, "t1");
}

/** What an attacker with database access does: change entry `at` and re-hash everything after it. */
function rewrite(es: LedgerEntry[], at: number): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  let prev = GENESIS_HASH;
  for (const e of es) {
    const { hash: _h, ...rest } = e;
    void _h;
    const draft = { ...rest, prev_hash: prev, ...(e.seq === at ? { output: { text: "herschreven" } } : {}) };
    const hash = entryHashV2(draft, prev);
    out.push({ ...draft, hash });
    prev = hash;
  }
  return out;
}

describe("signed checkpoints", () => {
  test("sign, then verify the signature and the chain against it", async () => {
    const es = await chain();
    const cp = signCheckpoint({ tenant_id: "t1", seq: 3, head_hash: es[2].hash }, keys.priv, Date.parse("2026-11-22T12:00:00Z"));
    expect(cp).toMatchObject({ tenant_id: "t1", seq: 3, head_hash: es[2].hash, ts: "2026-11-22T12:00:00.000Z" });
    expect(verifyCheckpointSignature(cp, keys.pub)).toBe(true);
    expect(verifyAgainstCheckpoint(es, cp, keys.pub)).toEqual({ ok: true });
  });

  test("a wrong key or a changed checkpoint field fails the signature", async () => {
    const es = await chain();
    const cp = signCheckpoint({ tenant_id: "t1", seq: 3, head_hash: es[2].hash }, keys.priv);
    expect(verifyCheckpointSignature(cp, pem().pub)).toBe(false);
    expect(verifyCheckpointSignature({ ...cp, seq: 2 }, keys.pub)).toBe(false);
    expect(verifyAgainstCheckpoint(es, { ...cp, head_hash: es[1].hash }, keys.pub)).toEqual({ ok: false, reason: "signature" });
  });

  test("a consistently rewritten chain verifies on its own, but contradicts the earlier checkpoint", async () => {
    const es = await chain();
    const cp = signCheckpoint({ tenant_id: "t1", seq: 3, head_hash: es[2].hash }, keys.priv);
    const forged = rewrite(es, 2);
    expect(verifyEntries(forged)).toMatchObject({ ok: true });
    expect(verifyAgainstCheckpoint(forged, cp, keys.pub)).toEqual({ ok: false, reason: "rewritten" });
  });

  test("a chain cut back below the checkpoint is caught", async () => {
    const es = await chain();
    const cp = signCheckpoint({ tenant_id: "t1", seq: 4, head_hash: es[3].hash }, keys.priv);
    expect(verifyAgainstCheckpoint(es.slice(0, 2), cp, keys.pub)).toEqual({ ok: false, reason: "truncated" });
  });

  test("a broken chain is reported even when the checkpoint entry matches", async () => {
    const es = await chain();
    const cp = signCheckpoint({ tenant_id: "t1", seq: 2, head_hash: es[1].hash }, keys.priv);
    es[3] = { ...es[3], output: { text: "anders" } };
    expect(verifyAgainstCheckpoint(es, cp, keys.pub)).toEqual({ ok: false, reason: "chain" });
  });
});
