import { projectMission } from "@/core/projection/mission";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import { resolveGate } from "@/core/gate/resolve";
import type { ExecuteIntent } from "@/limbs/execute";
import { expect, test, vi } from "vitest";

const intent: ExecuteIntent = {
  tenant_id: "t1", ledger_seq: 1, channel: "whatsapp", target: "31640001122",
  payload: { text: "Hoi Jan!", goal: "respond" },
};

async function seedDecideAndGate(db: Parameters<typeof ledger.append>[0]) {
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "decide",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d",
    output: { intent: "respond" }, rationale: "Nieuwe inbound.", confidence: 0.82,
  });
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "gate_request",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d",
    output: { decision: { intent: "respond", draft: { text: "Hoi Jan, morgen kan!" }, confidence: 0.82 }, execute: intent },
  });
}

test("an open gate_request appears in the approval queue with its draft", async () => {
  const { db } = makeLedger();
  await seedDecideAndGate(db);

  const m = projectMission(await ledger.getForTenant(db, "t1"));
  expect(m.approvalQueue).toHaveLength(1);
  expect(m.approvalQueue[0].seq).toBe(2);
  expect(m.approvalQueue[0].draft_text).toBe("Hoi Jan, morgen kan!");
  expect(m.leadBoard.NEW).toBe(1);
});

test("approving a gate removes it from the queue and it shows in the feed", async () => {
  const { db } = makeLedger();
  await seedDecideAndGate(db);
  await resolveGate(
    { tenant_id: "t1", ledger_seq: 2, decision: "approve", human_id: "salih" },
    { db, dispatchFn: vi.fn(async () => {}) },
  );

  const m = projectMission(await ledger.getForTenant(db, "t1"));
  expect(m.approvalQueue).toHaveLength(0); // resolved → no longer pending
  expect(m.feed[0].action_type).toBe("gate_approve"); // newest first
});

test("recovered-revenue counter sums value_estimate of WON state_changes", async () => {
  const { db } = makeLedger();
  await ledger.append(db, {
    tenant_id: "t1", actor: "system", action_type: "state_change",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d",
    output: { to: "WON", value_estimate: 25 },
  });
  await ledger.append(db, {
    tenant_id: "t1", actor: "system", action_type: "state_change",
    subject_ref: { lead_id: "lead-2" }, input_digest: "d",
    output: { to: "WON", value_estimate: 40 },
  });

  const m = projectMission(await ledger.getForTenant(db, "t1"));
  expect(m.recoveredRevenue).toBe(65);
  expect(m.wonReceipts).toHaveLength(2);
  expect(m.leadBoard.WON).toBe(2);
});
