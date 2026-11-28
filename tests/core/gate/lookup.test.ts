import { findOpenGateRequestSeq, gateRequestBelongsToContact } from "@/core/gate/lookup";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import type { Lead } from "@/core/lead/types";
import { expect, test } from "vitest";

test("finds the seq of an open gate_request for a lead", async () => {
  const { db } = makeLedger();
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "decide",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d", output: {},
  });
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "gate_request",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d", output: {},
  });
  const entries = await ledger.getForTenant(db, "t1");
  expect(findOpenGateRequestSeq(entries, "lead-1")).toBe(2);
});

test("returns null once the gate_request is resolved", async () => {
  const { db } = makeLedger();
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "gate_request",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d", output: {},
  });
  await ledger.append(db, {
    tenant_id: "t1", actor: "human", action_type: "gate_approve",
    subject_ref: { ledger_seq: 1 }, input_digest: "d", output: {},
  });
  const entries = await ledger.getForTenant(db, "t1");
  expect(findOpenGateRequestSeq(entries, "lead-1")).toBeNull();
});

test("returns null when the lead has no gate_request", async () => {
  const { db } = makeLedger();
  const entries = await ledger.getForTenant(db, "t1");
  expect(findOpenGateRequestSeq(entries, "lead-1")).toBeNull();
});

test("gateRequestBelongsToContact is true only for the owning session", async () => {
  const { db } = makeLedger();
  await ledger.append(db, {
    tenant_id: "t1", actor: "ai_brain", action_type: "gate_request",
    subject_ref: { lead_id: "lead-1" }, input_digest: "d", output: {},
  });
  const entries = await ledger.getForTenant(db, "t1");
  const leads: Lead[] = [
    {
      id: "lead-1", tenant_id: "t1", contact_external_id: "session-a", state: "NEW",
      channel_first_seen: "web_form", created_at: "now", updated_at: "now",
    },
  ];
  expect(gateRequestBelongsToContact(entries, leads, 1, "session-a")).toBe(true);
  expect(gateRequestBelongsToContact(entries, leads, 1, "session-b")).toBe(false);
});

test("gateRequestBelongsToContact is false for a non-existent seq", async () => {
  expect(gateRequestBelongsToContact([], [], 1, "session-a")).toBe(false);
});
