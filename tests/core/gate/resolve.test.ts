import { resolveGate, GateResolveError } from "@/core/gate/resolve";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import type { ExecuteIntent } from "@/limbs/execute";
import { expect, test, vi } from "vitest";

const intent: ExecuteIntent = {
  tenant_id: "t1", ledger_seq: 1, channel: "whatsapp", target: "31640001122",
  payload: { text: "Hoi Jan!", goal: "respond" },
};

async function seedGateRequest(db: Parameters<typeof ledger.append>[0]) {
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "decide",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d", output: { intent: "respond" },
  });
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "gate_request",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d",
    output: { decision: { intent: "respond" }, execute: intent },
  });
}

test("approving a gated action writes gate_approve then dispatches", async () => {
  const { db } = makeLedger();
  await seedGateRequest(db);
  const dispatchFn = vi.fn(async () => {});

  const { dispatched } = await resolveGate(
    { tenant_id: "t1", ledger_seq: 2, decision: "approve", human_id: "salih" },
    { db, dispatchFn },
  );

  expect(dispatched).toBe(true);
  expect(dispatchFn).toHaveBeenCalledTimes(1);
  const entries = await ledger.getForTenant(db, "t1");
  expect(entries.map((e) => e.action_type)).toEqual(["decide", "gate_request", "gate_approve"]);
  expect(entries[2].actor).toBe("human");
  expect(entries[2].human_id).toBe("salih");
});

test("rejecting writes gate_reject and does NOT dispatch", async () => {
  const { db } = makeLedger();
  await seedGateRequest(db);
  const dispatchFn = vi.fn(async () => {});

  const { dispatched } = await resolveGate(
    { tenant_id: "t1", ledger_seq: 2, decision: "reject", human_id: "salih" },
    { db, dispatchFn },
  );

  expect(dispatched).toBe(false);
  expect(dispatchFn).not.toHaveBeenCalled();
  const entries = await ledger.getForTenant(db, "t1");
  expect(entries.at(-1)!.action_type).toBe("gate_reject");
});

test("a gate cannot be resolved twice", async () => {
  const { db } = makeLedger();
  await seedGateRequest(db);
  const dispatchFn = vi.fn(async () => {});
  await resolveGate({ tenant_id: "t1", ledger_seq: 2, decision: "approve", human_id: "salih" }, { db, dispatchFn });

  await expect(
    resolveGate({ tenant_id: "t1", ledger_seq: 2, decision: "approve", human_id: "salih" }, { db, dispatchFn }),
  ).rejects.toBeInstanceOf(GateResolveError);
  expect(dispatchFn).toHaveBeenCalledTimes(1); // not dispatched a second time
});

test("resolving a non-existent gate throws", async () => {
  const { db } = makeLedger();
  const dispatchFn = vi.fn(async () => {});
  await expect(
    resolveGate({ tenant_id: "t1", ledger_seq: 99, decision: "approve", human_id: "salih" }, { db, dispatchFn }),
  ).rejects.toBeInstanceOf(GateResolveError);
});
