import { chainLabel, projectVerantwoording } from "@/core/projection/verantwoording";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import { resolveGate } from "@/core/gate/resolve";
import { revertExecute } from "@/core/revert/revert";
import type { ExecuteIntent } from "@/limbs/execute";
import { expect, test, vi } from "vitest";

const intent: ExecuteIntent = {
  tenant_id: "t1", ledger_seq: 1, channel: "whatsapp", target: "31640001122", payload: { text: "Hoi!" },
};

test("reports an intact chain, gate stats, and revert-able executes", async () => {
  const { db } = makeLedger();
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "gate_request", subject_ref: { lead_id: "l1" },
    input_digest: "d", output: { decision: { intent: "respond" }, execute: intent },
  });
  await resolveGate({ tenant_id: "t1", ledger_seq: 1, decision: "approve", human_id: "salih" },
    { db, dispatchFn: vi.fn(async () => {}) });
  await ledger.append(db, {
    tenant_id: "t1", actor: "n8n", action_type: "execute", subject_ref: { ledger_seq: 1 },
    input_digest: "d", output: { channel: "whatsapp", target: "31640001122", ok: true },
  });

  const v = projectVerantwoording(await ledger.getForTenant(db, "t1"));
  expect(v.chain.ok).toBe(true);
  expect(v.gate).toMatchObject({ requested: 1, approved: 1, rejected: 0, approvalRate: 1 });
  expect(v.executes).toEqual([{ seq: 3, ts: expect.any(String), reverted: false }]);
});

test("marks an execute as reverted after a revert entry", async () => {
  const { db } = makeLedger();
  await ledger.append(db, {
    tenant_id: "t1", actor: "n8n", action_type: "execute", subject_ref: { ledger_seq: 1 },
    input_digest: "d", output: { channel: "whatsapp", target: "31640001122", ok: true },
  });
  await revertExecute({ tenant_id: "t1", ledger_seq: 1, human_id: "salih", reason: "fout" },
    { db, dispatchFn: vi.fn(async () => {}) });

  const v = projectVerantwoording(await ledger.getForTenant(db, "t1"));
  expect(v.reverts).toBe(1);
  expect(v.executes[0].reverted).toBe(true);
});

test("detects a broken chain", async () => {
  const { db } = makeLedger();
  await ledger.append(db, {
    tenant_id: "t1", actor: "system", action_type: "observe", subject_ref: {}, input_digest: "d", output: {},
  });
  db._tamper("t1", 1, { rationale: "tampered after the fact" });

  const v = projectVerantwoording(await ledger.getForTenant(db, "t1"));
  expect(v.chain.ok).toBe(false);
  expect(v.chain.brokenAtSeq).toBe(1);
});

// Phase 3 (spec 4.1): the header says honestly what was verified.
test("chainLabel: broken, intact, and intact with legacy v1 entries", () => {
  expect(chainLabel({ ok: false, brokenAtSeq: 7, reason: "hash", legacy: { total: 0, verified: 0 } })).toBe("KETEN GEBROKEN @ #7");
  expect(chainLabel({ ok: true, legacy: { total: 0, verified: 0 } })).toBe("KETEN INTACT · hash-geverifieerd");
  expect(chainLabel({ ok: true, legacy: { total: 3, verified: 3 } })).toBe("KETEN INTACT · hash-geverifieerd (incl. 3 regels in het oude formaat)");
  expect(chainLabel({ ok: true, legacy: { total: 3, verified: 1 } })).toBe("KETEN INTACT · 2 van 3 regels in het oude formaat niet volledig verifieerbaar");
});
