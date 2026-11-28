import { makeLedger } from "@/core/ledger/ledger";
import { GENESIS_HASH } from "@/core/ledger/hash";
import { expect, test } from "vitest";

const base = { subject_ref: {}, input_digest: "d", output: {} } as const;

test("append chains hashes and increments seq per tenant", async () => {
  const { db, ledger } = makeLedger();
  const a = await ledger.append(db, { tenant_id: "t1", actor: "system", action_type: "observe", ...base });
  const b = await ledger.append(db, { tenant_id: "t1", actor: "ai_brain", action_type: "decide", ...base, input_digest: "d2" });
  expect(a.seq).toBe(1);
  expect(a.prev_hash).toBe(GENESIS_HASH);
  expect(b.seq).toBe(2);
  expect(b.prev_hash).toBe(a.hash);
});

test("verifyChain detects tampering", async () => {
  const { db, ledger } = makeLedger();
  await ledger.append(db, { tenant_id: "t1", actor: "system", action_type: "observe", ...base });
  const res1 = await ledger.verifyChain(db, "t1");
  expect(res1.ok).toBe(true);
  db._tamper("t1", 1, { output: { evil: true } });
  const res2 = await ledger.verifyChain(db, "t1");
  expect(res2.ok).toBe(false);
  expect(res2.brokenAtSeq).toBe(1);
});

test("seq is independent per tenant", async () => {
  const { db, ledger } = makeLedger();
  const a = await ledger.append(db, { tenant_id: "t1", actor: "system", action_type: "observe", ...base });
  const b = await ledger.append(db, { tenant_id: "t2", actor: "system", action_type: "observe", ...base });
  expect(a.seq).toBe(1);
  expect(b.seq).toBe(1);
});
