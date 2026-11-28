import { resolveGate, GateResolveError } from "@/core/gate/resolve";
import { expireGates } from "@/core/gate/expire";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import { logHalt } from "@/core/tenant/halt";
import type { ExecuteIntent } from "@/limbs/execute";
import { describe, expect, test, vi } from "vitest";

// Phase 3 (spec 4.3, 4.4): a halt means halt, and a proposal that waits too long expires.

const intent: ExecuteIntent = { tenant_id: "t1", ledger_seq: 1, channel: "whatsapp", target: "31640001122", payload: { text: "Hoi" } };
const HOUR = 3_600_000;

async function seed() {
  const { db } = makeLedger();
  await ledger.append(db, { tenant_id: "t1", actor: "ai_brain", action_type: "gate_request", subject_ref: { lead_id: "l1" },
    input_digest: "d", output: { execute: intent } });
  const requestTs = Date.parse((await db.allForTenant("t1"))[0].ts);
  return { db, requestTs };
}
const approve = { tenant_id: "t1", ledger_seq: 1, decision: "approve" as const, human_id: "operator" };
const reject = { ...approve, decision: "reject" as const };

describe("a halt also stops approvals that were already waiting", () => {
  test("approve during a halt recorded in the ledger is refused and dispatches nothing", async () => {
    const { db } = await seed();
    await logHalt(db, { tenant_id: "t1", paused: true, human_id: "operator" });
    const dispatchFn = vi.fn(async () => {});
    await expect(resolveGate(approve, { db, dispatchFn })).rejects.toThrow(new GateResolveError("tenant halted"));
    expect(dispatchFn).not.toHaveBeenCalled();
    expect((await db.allForTenant("t1")).some((e) => e.action_type === "gate_approve")).toBe(false);
  });

  test("approve is refused when the stored tenant status says paused", async () => {
    const { db } = await seed();
    const dispatchFn = vi.fn(async () => {});
    await expect(resolveGate(approve, { db, dispatchFn, tenantStatus: async () => "paused" })).rejects.toThrow("tenant halted");
    expect(dispatchFn).not.toHaveBeenCalled();
  });

  test("reject during a halt is allowed: it carries nothing out", async () => {
    const { db } = await seed();
    await logHalt(db, { tenant_id: "t1", paused: true, human_id: "operator" });
    const res = await resolveGate(reject, { db, dispatchFn: vi.fn(async () => {}) });
    expect(res).toMatchObject({ dispatched: false, gate: { action_type: "gate_reject" } });
  });

  test("after a resume, approve works again", async () => {
    const { db } = await seed();
    await logHalt(db, { tenant_id: "t1", paused: true, human_id: "operator" });
    await logHalt(db, { tenant_id: "t1", paused: false, human_id: "operator" });
    const dispatchFn = vi.fn(async () => {});
    expect(await resolveGate(approve, { db, dispatchFn, tenantStatus: async () => "active" })).toMatchObject({ dispatched: true });
    expect(dispatchFn).toHaveBeenCalledTimes(1);
  });
});

describe("a proposal that waits too long expires", () => {
  test("approve after the TTL is refused", async () => {
    const { db, requestTs } = await seed();
    const dispatchFn = vi.fn(async () => {});
    await expect(resolveGate(approve, { db, dispatchFn, now: () => requestTs + 73 * HOUR, gateTtlMs: 72 * HOUR }))
      .rejects.toThrow("gate expired");
    expect(dispatchFn).not.toHaveBeenCalled();
    expect(await resolveGate(approve, { db, dispatchFn, now: () => requestTs + 71 * HOUR, gateTtlMs: 72 * HOUR }))
      .toMatchObject({ dispatched: true });
  });

  test("the sweep closes each expired gate once, on the record, and leaves the rest alone", async () => {
    const { db } = await seed();
    const gate = { tenant_id: "t1", actor: "ai_brain" as const, action_type: "gate_request" as const, subject_ref: {}, input_digest: "d", output: { execute: intent } };
    await ledger.append(db, gate); // seq 2: fresh
    await ledger.append(db, gate); // seq 3: old but already rejected
    await resolveGate({ ...reject, ledger_seq: 3 }, { db, dispatchFn: vi.fn(async () => {}) });
    const now = Date.now();
    const old = new Date(now - 80 * HOUR).toISOString();
    db._tamper("t1", 1, { ts: old });
    db._tamper("t1", 3, { ts: old });
    expect(await expireGates(db, "t1", { now, ttlMs: 72 * HOUR })).toBe(1);
    expect(await expireGates(db, "t1", { now, ttlMs: 72 * HOUR })).toBe(0);
    const closed = (await db.allForTenant("t1")).filter((e) => e.action_type === "gate_reject" && e.actor === "system");
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({ subject_ref: { ledger_seq: 1 }, output: { decision: "reject", reason: "expired" } });
    expect(closed[0].rationale).toBe("Verlopen: geen akkoord binnen 72 uur");
    await expect(resolveGate(approve, { db, dispatchFn: vi.fn(async () => {}) })).rejects.toThrow("already resolved");
  });
});
